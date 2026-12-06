import { beforeEach, describe, expect, test } from 'vitest'
import { bookingActivity, addNote } from '@/lib/activity'
import { cancelBooking, getBookingDetail, markPaid, recordPayment, searchAll } from '@/lib/admin'
import { boardingList, checkIn, undoCheckIn } from '@/lib/boarding'
import { addCompanion, removeCompanion } from '@/lib/companions'
import { createDb, type Db } from '@/lib/db'
import { expireHolds } from '@/lib/expiry'
import { listNotifications } from '@/lib/notifications'
import { receipt } from '@/lib/receipts'
import { createBooking } from '@/lib/registration'
import { assignBus } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { saveTrip } from '@/lib/tripAdmin'
import { seatsTaken } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const hours = (n: number) => new Date(NOW.getTime() + n * 3600_000)
let db: Db
let staffId: string
let n = 0
const someone = (o = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...o }) }
async function book(overrides = {}, lead = {}) {
  const r = await createBooking(db, registration({ lead: someone(lead), ...overrides }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return r
}
const statusOf = async (id: string) => (await db.first<{ status: string }>('SELECT status FROM bookings WHERE id = ?', id))!.status
const bucket = { deleted: [] as string[], async put() {}, async get() { return null }, async delete(key: string) { this.deleted.push(key) } }

beforeEach(async () => {
  n = 0; bucket.deleted = []
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('expireHolds', () => {
  test('an unpaid booking past its deadline is expired, its seat freed, and staff are told', async () => {
    const b = await book()
    expect(await expireHolds(db, hours(47))).toBe(0)
    expect(await expireHolds(db, hours(49))).toBe(1)
    expect(await statusOf(b.bookingId)).toBe('expired')
    expect(await seatsTaken(db, TRIP_ID)).toBe(0)
    expect((await listNotifications(db))[0]).toMatchObject({ kind: 'booking.expired', booking_id: b.bookingId })
    expect(await expireHolds(db, hours(50))).toBe(0)
  })
  test('a deposit, full payment or a trip without a deadline keeps the booking', async () => {
    const deposit = await book(); const paid = await book()
    await recordPayment(db, deposit.bookingId, 100, 'cash', staffId, NOW)
    await markPaid(db, paid.bookingId, staffId, NOW, '')
    await db.run('UPDATE trips SET hold_hours = NULL WHERE id = ?', TRIP_ID)
    const open = await book()
    expect(await expireHolds(db, hours(500))).toBe(0)
    expect([await statusOf(deposit.bookingId), await statusOf(paid.bookingId), await statusOf(open.bookingId)]).toEqual(['pending', 'paid', 'pending'])
  })
  test('a new registration takes the seat an expired hold was sitting on', async () => {
    await db.run('UPDATE trips SET buses = 1, seats_per_bus = 1 WHERE id = ?', TRIP_ID)
    await book()
    const late = await createBooking(db, registration({ lead: someone() }), hours(49))
    expect(late.ok).toBe(true)
  })
})

describe('receipts', () => {
  test('each confirmed payment has a numbered receipt with the balance after it', async () => {
    const b = await book()
    await recordPayment(db, b.bookingId, 300, 'cash', staffId, NOW, 'عربون')
    await recordPayment(db, b.bookingId, 725, 'fawran', staffId, hours(1))
    const payments = (await getBookingDetail(db, b.bookingId))!.payments
    const second = payments.find((p) => p.amount === 725)!
    expect(await receipt(db, second.id)).toMatchObject({ number: `${b.number}-2`, amount: 725, method: 'fawran', paid_so_far: 1025, remaining: 0, total: 1025, lead_name: 'محمد أحمد عبد الله', staff_name: 'أحمد' })
    expect(await receipt(db, payments.find((p) => p.amount === 300)!.id)).toMatchObject({ number: `${b.number}-1`, paid_so_far: 300, remaining: 725, note: 'عربون' })
    expect(await receipt(db, 'nope')).toBeNull()
  })
})

describe('activity', () => {
  test('the booking shows what happened to it, newest first, with who did it', async () => {
    const b = await book()
    await recordPayment(db, b.bookingId, 300, 'cash', staffId, NOW)
    expect(await addNote(db, b.bookingId, '  اتصل وطلب مهلة أسبوعًا ', staffId)).toEqual({ ok: true })
    expect(await addNote(db, b.bookingId, ' ', staffId)).toEqual({ ok: false, error: 'invalid' })
    await cancelBooking(db, b.bookingId, staffId, 'سافر مع حملة أخرى')
    const log = await bookingActivity(db, b.bookingId)
    expect(log.map((e) => e.text)).toEqual(['أُلغي الحجز: سافر مع حملة أخرى', 'ملاحظة: اتصل وطلب مهلة أسبوعًا', 'دفعة 300 ريال نقدًا، الباقي 725', 'سجّل المعتمر الحجز'])
    expect(log[0].who).toBe('أحمد')
    expect(log.at(-1)!.who).toBeNull()
  })
})

describe('boarding', () => {
  test('someone with no bus who boards the bus being loaded is put on it, with their whole booking', async () => {
    const b = await book()
    const r = await checkIn(db, TRIP_ID, b.pilgrims[0].id, 'go', staffId, NOW, 2)
    expect(r).toMatchObject({ ok: true, wrong_bus: false, bus_no: 2, placed: true })
    expect((await db.all<{ bus_no: number }>('SELECT bus_no FROM pilgrims WHERE booking_id = ?', b.bookingId)).every((p) => p.bus_no === 2)).toBe(true)
  })
  test('without a bus chosen on the scanner, nobody is placed', async () => {
    const b = await book()
    expect(await checkIn(db, TRIP_ID, b.pilgrims[0].id, 'go', staffId, NOW)).toMatchObject({ ok: true, bus_no: null, placed: false })
  })
  test('a pilgrim is checked onto the bus once, and a wrong bus is flagged', async () => {
    const b = await book(); const other = await book()
    await assignBus(db, b.bookingId, 1, staffId); await assignBus(db, other.bookingId, 2, staffId)
    const id = b.pilgrims[0].id
    expect(await checkIn(db, TRIP_ID, id, 'go', staffId, NOW, 1)).toMatchObject({ ok: true, already: false, wrong_bus: false, name_ar: 'محمد أحمد عبد الله', bus_no: 1 })
    expect(await checkIn(db, TRIP_ID, id, 'go', staffId, hours(1), 1)).toMatchObject({ ok: true, already: true })
    expect(await checkIn(db, TRIP_ID, other.pilgrims[0].id, 'go', staffId, NOW, 1)).toMatchObject({ ok: true, wrong_bus: true, bus_no: 2 })
    expect(await checkIn(db, TRIP_ID, 'nobody', 'go', staffId, NOW)).toEqual({ ok: false, error: 'not_found' })
    const list = await boardingList(db, TRIP_ID, 'go', 1)
    expect(list.map((p) => [p.pilgrim_id, p.boarded])).toEqual([[id, 1]])
    expect((await boardingList(db, TRIP_ID, 'back')).every((p) => !p.boarded)).toBe(true)
    await undoCheckIn(db, id, 'go')
    expect((await boardingList(db, TRIP_ID, 'go', 1))[0].boarded).toBe(0)
  })
  test('someone from another trip or a cancelled booking is not boarded', async () => {
    const b = await book()
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", b.bookingId)
    expect(await checkIn(db, TRIP_ID, b.pilgrims[0].id, 'go', staffId, NOW)).toEqual({ ok: false, error: 'not_found' })
  })
})

describe('companions', () => {
  test('a companion is added with their price and seat, and removed again', async () => {
    const b = await book()
    const added = await addCompanion(db, b.bookingId, someone({ relation: 'زوجة', gender: 'female', phone: '' }), staffId, NOW)
    if (!added.ok) throw new Error(JSON.stringify(added))
    let d = (await getBookingDetail(db, b.bookingId))!
    expect([d.booking.people_count, d.booking.seats, d.booking.amount, d.pilgrims.length]).toEqual([2, 2, 2050, 2])
    expect(await removeCompanion(db, bucket, d.pilgrims.find((p) => p.is_lead)!.id, staffId, 'خطأ')).toEqual({ ok: false, error: 'lead' })
    await db.run("INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES ('d1', ?, 'passport', 'trip/x/passport', 'uploaded')", added.pilgrimId)
    expect(await removeCompanion(db, bucket, added.pilgrimId, staffId, '')).toEqual({ ok: false, error: 'invalid' })
    expect(await removeCompanion(db, bucket, added.pilgrimId, staffId, 'لن تسافر')).toEqual({ ok: true })
    d = (await getBookingDetail(db, b.bookingId))!
    expect([d.booking.people_count, d.booking.seats, d.booking.amount, d.pilgrims.length]).toEqual([1, 1, 1025, 1])
    expect(bucket.deleted).toEqual([])
    expect(await db.first(`SELECT detail FROM audit_log WHERE action = 'file.retired'`)).toEqual({ detail: JSON.stringify({ key: 'trip/x/passport' }) })
    expect((await bookingActivity(db, b.bookingId)).map((e) => e.text).slice(0, 2)).toEqual(['حُذف مرافق: محمد أحمد عبد الله (لن تسافر)', 'أُضيف مرافق: محمد أحمد عبد الله'])
  })
  test('adding is refused when the bus is full, the passport is already on the trip, or the booking is closed', async () => {
    const b = await book(); const other = await book()
    const taken = (await getBookingDetail(db, other.bookingId))!.pilgrims[0].passport_no
    expect(await addCompanion(db, b.bookingId, someone({ relation: 'أخ', passport_no: taken }), staffId, NOW)).toEqual({ ok: false, error: 'duplicate_passport' })
    expect(await addCompanion(db, b.bookingId, someone({ relation: '' }), staffId, NOW)).toMatchObject({ ok: false, error: 'invalid' })
    await db.run('UPDATE trips SET buses = 1, seats_per_bus = 2 WHERE id = ?', TRIP_ID)
    expect(await addCompanion(db, b.bookingId, someone({ relation: 'أخ' }), staffId, NOW)).toEqual({ ok: false, error: 'trip_full' })
    await cancelBooking(db, b.bookingId, staffId, 'x')
    expect(await addCompanion(db, b.bookingId, someone({ relation: 'أخ' }), staffId, NOW)).toEqual({ ok: false, error: 'not_open' })
  })
  test('a companion cannot be removed once more has been paid than the booking would then cost', async () => {
    const b = await book()
    const added = await addCompanion(db, b.bookingId, someone({ relation: 'ابن' }), staffId, NOW)
    if (!added.ok) throw new Error('add')
    await recordPayment(db, b.bookingId, 1500, 'cash', staffId, NOW)
    expect(await removeCompanion(db, bucket, added.pilgrimId, staffId, 'لن يسافر')).toEqual({ ok: false, error: 'paid_more' })
  })
})

describe('searchAll', () => {
  test('finds a booking in any trip by name, phone, passport or number', async () => {
    const first = await book({}, { name_ar: 'خالد سعيد' })
    const next = await saveTrip(db, { name: 'عمرة شعبان', depart_date: '2027-01-21', return_date: '2027-01-30', register_until: '2027-01-14', buses: 1, seats_per_bus: 49, hotel: 'الرابح', visits_madinah: true, price_no_visa: 600, price_with_visa: 1050, rooms: ['quad'], hold_hours: null, status: 'open' }, staffId)
    if (!next.ok) throw new Error('trip')
    const second = await book({ tripId: next.id }, { name_ar: 'خالد منصور', phone: '+97466612345' })
    expect((await searchAll(db, 'خالد')).map((r) => [r.number, r.trip_name])).toEqual([[second.number, 'عمرة شعبان'], [first.number, 'عمرة إجازة نصف العام']])
    expect((await searchAll(db, '6661')).map((r) => r.id)).toEqual([second.bookingId])
    expect((await searchAll(db, first.number.toLowerCase())).map((r) => r.id)).toEqual([first.bookingId])
    expect(await searchAll(db, ' ')).toEqual([])
    expect(await searchAll(db, 'x')).toEqual([])
  })
})
