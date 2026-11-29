import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, recordPayment, reopenBooking, resetAccessCode, setBookingAmount } from '@/lib/admin'
import { addCompanion } from '@/lib/companions'
import { createDb, type Db } from '@/lib/db'
import { expireHolds } from '@/lib/expiry'
import { createBooking } from '@/lib/registration'
import { addRoom, assignRoom, deleteRoom, roomingBoard } from '@/lib/rooms'
import { sessionStamp } from '@/lib/stamp'
import { changePassword, createFirstAdmin } from '@/lib/staff'
import { seatsTaken } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const hours = (n: number) => new Date(NOW.getTime() + n * 3600_000)
let db: Db
let staffId: string
let n = 0
const someone = (o = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...o }) }
async function book(lead = {}, at = NOW) {
  const r = await createBooking(db, registration({ lead: someone(lead) }), at)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return r
}
const statusOf = async (id: string) => (await db.first<{ status: string; hold_until: string | null }>('SELECT status, hold_until FROM bookings WHERE id = ?', id))!

beforeEach(async () => {
  n = 0
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('rooms after a cancellation', () => {
  test('the bed of a cancelled pilgrim is free again, and an emptied room can be removed', async () => {
    const r = await addRoom(db, TRIP_ID, { label: '1', kind: 'men', capacity: 1 }, staffId)
    if (!r.ok) throw new Error('room')
    const a = await book(); const b = await book()
    expect(await assignRoom(db, [a.pilgrims[0].id], r.id, staffId)).toEqual({ ok: true })
    await cancelBooking(db, a.bookingId, staffId, 'سافر مع غيرنا')
    expect((await roomingBoard(db, TRIP_ID)).rooms[0].people).toEqual([])
    expect(await assignRoom(db, [b.pilgrims[0].id], r.id, staffId)).toEqual({ ok: true })
    await cancelBooking(db, b.bookingId, staffId, 'x')
    expect(await deleteRoom(db, r.id, staffId)).toEqual({ ok: true })
  })
})

describe('a booking set to cost nothing', () => {
  test('is settled at once and does not expire', async () => {
    const b = await book()
    expect(await setBookingAmount(db, b.bookingId, 0, staffId, 'ضيف الحملة')).toEqual({ ok: true })
    expect((await statusOf(b.bookingId)).status).toBe('paid')
    expect(await expireHolds(db, hours(100))).toBe(0)
  })
})

describe('reopenBooking', () => {
  test('a booking that expired comes back with a fresh deadline while seats remain', async () => {
    const b = await book()
    await expireHolds(db, hours(49))
    expect(await reopenBooking(db, b.bookingId, staffId, hours(50))).toEqual({ ok: true })
    expect(await statusOf(b.bookingId)).toEqual({ status: 'pending', hold_until: hours(98).toISOString() })
    expect(await seatsTaken(db, TRIP_ID)).toBe(1)
    expect(await recordPayment(db, b.bookingId, 100, 'cash', staffId, hours(51))).toEqual({ ok: true })
    expect(await reopenBooking(db, b.bookingId, staffId, hours(52))).toEqual({ ok: false, error: 'not_closed' })
  })
  test('refused when the seats are gone or the passport has been booked again', async () => {
    const b = await book()
    await cancelBooking(db, b.bookingId, staffId, 'x')
    await db.run('UPDATE trips SET buses = 1, seats_per_bus = 1 WHERE id = ?', TRIP_ID)
    const other = await book()
    expect(await reopenBooking(db, b.bookingId, staffId, NOW)).toEqual({ ok: false, error: 'trip_full' })
    await cancelBooking(db, other.bookingId, staffId, 'x')
    const passport = (await db.first<{ passport_no: string }>('SELECT passport_no FROM pilgrims WHERE booking_id = ?', b.bookingId))!.passport_no
    await createBooking(db, registration({ lead: someone({ passport_no: passport }) }), NOW)
    expect(await reopenBooking(db, b.bookingId, staffId, NOW)).toEqual({ ok: false, error: 'duplicate_passport' })
  })
})

describe('adding a companion to a booking already paid', () => {
  test('is allowed and leaves the new share to pay', async () => {
    const b = await book()
    await recordPayment(db, b.bookingId, 1025, 'cash', staffId, NOW)
    expect((await statusOf(b.bookingId)).status).toBe('paid')
    const added = await addCompanion(db, b.bookingId, someone({ relation: 'ابن' }), staffId, NOW)
    expect(added).toMatchObject({ ok: true })
    expect(await statusOf(b.bookingId)).toEqual({ status: 'pending', hold_until: null })
    expect((await db.first<{ amount: number }>('SELECT amount FROM bookings WHERE id = ?', b.bookingId))!.amount).toBe(2050)
  })
})

describe('session stamps', () => {
  test('a new access code changes the pilgrim stamp, so devices signed in with the old one are signed out', async () => {
    const b = await book()
    const before = await sessionStamp(db, 'pilgrim', b.bookingId)
    expect(before).toMatch(/^.{12}$/)
    expect(await sessionStamp(db, 'pilgrim', b.bookingId)).toBe(before)
    await resetAccessCode(db, b.bookingId, staffId)
    expect(await sessionStamp(db, 'pilgrim', b.bookingId)).not.toBe(before)
  })
  test('a new password changes the staff stamp, and an unknown id has none', async () => {
    const before = await sessionStamp(db, 'staff', staffId)
    expect(await changePassword(db, staffId, 'a-long-passphrase', 'another-long-one')).toMatchObject({ ok: true })
    expect(await sessionStamp(db, 'staff', staffId)).not.toBe(before)
    expect(await sessionStamp(db, 'staff', 'nobody')).toBeNull()
  })
})
