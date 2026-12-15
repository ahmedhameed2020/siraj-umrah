import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, cardRows, setBookingPlacement } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { savePilgrimDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} }
let db: Db
let staffId: string
let family: Extract<Awaited<ReturnType<typeof createBooking>>, { ok: true }>
let other: Extract<Awaited<ReturnType<typeof createBooking>>, { ok: true }>

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
  const a = await createBooking(db, registration({ companions: [person({ name_ar: 'يوسف محمد', passport_no: passportNo(1), relation: 'ابن' })] }), NOW)
  const b = await createBooking(db, registration({ lead: person({ name_ar: 'خالد سعيد', passport_no: passportNo(2) }) }), NOW)
  if (!a.ok || !b.ok) throw new Error('bookings')
  family = a; other = b
})

describe('setBookingPlacement', () => {
  test('staff note the room and bus numbers, and it is logged', async () => {
    expect(await setBookingPlacement(db, family.bookingId, { roomNo: ' ٤١٢ ', busNo: '1' }, staffId)).toEqual({ ok: true })
    expect(await db.first('SELECT room_no, bus_no FROM bookings WHERE id = ?', family.bookingId)).toEqual({ room_no: '412', bus_no: '1' })
    expect(await db.first("SELECT detail FROM audit_log WHERE action = 'booking.placement'")).toEqual({ detail: JSON.stringify({ roomNo: '412', busNo: '1' }) })
  })
  test('an empty value clears the number', async () => {
    await setBookingPlacement(db, family.bookingId, { roomNo: '412', busNo: '1' }, staffId)
    await setBookingPlacement(db, family.bookingId, { roomNo: '', busNo: '1' }, staffId)
    expect(await db.first('SELECT room_no, bus_no FROM bookings WHERE id = ?', family.bookingId)).toEqual({ room_no: null, bus_no: '1' })
  })
  test('something too long to be a room or bus number is refused', async () => {
    expect(await setBookingPlacement(db, family.bookingId, { roomNo: 'x'.repeat(13), busNo: '' }, staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await setBookingPlacement(db, 'nope', { roomNo: '1', busNo: '' }, staffId)).toEqual({ ok: false, error: 'not_found' })
  })
})

describe('cardRows', () => {
  test('one card per pilgrim of the trip, with the photo when there is one', async () => {
    await setBookingPlacement(db, family.bookingId, { roomNo: '412', busNo: '1' }, staffId)
    await savePilgrimDocument(db, bucket, { bookingId: family.bookingId, pilgrimId: family.pilgrims[1].id, kind: 'photo', bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]) })
    const cards = await cardRows(db, { tripId: TRIP_ID })
    expect(cards.map((c) => c.name_ar)).toEqual(['محمد أحمد عبد الله', 'يوسف محمد', 'خالد سعيد'])
    expect(cards[0]).toMatchObject({ number: 'SH-1218-001', room_no: '412', bus_no: '1', nationality: 'مصري', photo_id: null })
    expect(cards[1].photo_id).toEqual(expect.any(String))
  })
  test('can be limited to one booking, and leaves out cancelled ones', async () => {
    expect((await cardRows(db, { tripId: TRIP_ID, bookingId: other.bookingId })).map((c) => c.name_ar)).toEqual(['خالد سعيد'])
    await cancelBooking(db, other.bookingId, staffId, 'تجربة')
    expect(await cardRows(db, { tripId: TRIP_ID })).toHaveLength(2)
  })
  test('can be limited to one bus, in seat order with the unseated last', async () => {
    const [dad, son] = family.pilgrims.map((x) => x.id)
    const [khalid] = other.pilgrims.map((x) => x.id)
    await db.run('UPDATE pilgrims SET bus_no = 2, seat_no = 7 WHERE id = ?', dad)
    await db.run('UPDATE pilgrims SET bus_no = 2, seat_no = 3 WHERE id = ?', khalid)
    await db.run('UPDATE pilgrims SET bus_no = 2, seat_no = NULL WHERE id = ?', son)
    expect((await cardRows(db, { tripId: TRIP_ID, busNo: 2 })).map((c) => c.name_ar)).toEqual(['خالد سعيد', 'محمد أحمد عبد الله', 'يوسف محمد'])
    await db.run('UPDATE pilgrims SET bus_no = 1 WHERE id = ?', son)
    expect((await cardRows(db, { tripId: TRIP_ID, busNo: 1 })).map((c) => c.name_ar)).toEqual(['يوسف محمد'])
    expect(await cardRows(db, { tripId: TRIP_ID, busNo: 3 })).toEqual([])
    // A bus written on the booking by hand counts too.
    await db.run('UPDATE pilgrims SET bus_no = NULL WHERE id = ?', son)
    await setBookingPlacement(db, family.bookingId, { roomNo: '', busNo: '3' }, staffId)
    expect((await cardRows(db, { tripId: TRIP_ID, busNo: 3 })).map((c) => c.name_ar)).toEqual(['يوسف محمد'])
  })
  test('carries no passport or ID numbers', async () => {
    expect(JSON.stringify(await cardRows(db, { tripId: TRIP_ID }))).not.toMatch(/A12345678|28481800123/)
  })
})
