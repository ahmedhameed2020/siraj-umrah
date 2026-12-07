import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { importBookings } from '@/lib/importBookings'
import type { ImportRow } from '@/lib/importList'
import { seatsTaken } from '@/lib/trips'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-02T08:00:00Z')
let db: Db
let staff: string
beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staff = admin.id
})

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  line: 2, name_ar: 'خالد سمير', name_en: '', qid: '28581800123', passport_no: 'A12345678', passport_expiry: '', birth_date: '',
  gender: 'male', nationality: 'مصري', phone: '+97433001122', note: '', missing: [], problems: [], ...over,
})

describe('importBookings', () => {
  test('each person becomes their own booking, waiting for payment with no deadline', async () => {
    const r = await importBookings(db, { tripId: TRIP_ID, service: 'trip_visa', rows: [row(), row({ name_ar: 'هدى كمال', qid: '29081800456', passport_no: 'A7654321', gender: 'female' })] }, staff, NOW)
    expect(r).toMatchObject({ ok: true, created: 2, skipped: [] })
    const bookings = await db.all<Record<string, unknown>>('SELECT * FROM bookings ORDER BY number')
    expect(bookings).toHaveLength(2)
    expect(bookings[0]).toMatchObject({ status: 'pending', hold_until: null, people_count: 1, seats: 1, amount: 1025, pay_method: 'cash' })
    expect(bookings.map((b) => b.number)).toEqual(['SH-1218-001', 'SH-1218-002'])
    expect(await seatsTaken(db, TRIP_ID)).toBe(2)
    // Each line says which booking and pilgrim it became, so its passport image can follow.
    if (!r.ok) throw new Error('import')
    const lead = await db.first<{ id: string; booking_id: string }>('SELECT id, booking_id FROM pilgrims WHERE passport_no = ?', 'A7654321')
    expect(r.ids).toContainEqual({ line: 2, bookingId: lead!.booking_id, pilgrimId: lead!.id })
  })

  test('what is missing is saved empty, ready to complete later', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row({ gender: '', passport_no: '', nationality: '' })] }, staff, NOW)
    const p = await db.first<Record<string, unknown>>('SELECT * FROM pilgrims')
    expect(p).toMatchObject({ is_lead: 1, name_ar: 'خالد سمير', name_en: '', gender: '', passport_no: '', birth_date: '', passport_expiry: '', resident: 1, qid: '28581800123', passport_warning: 0 })
  })

  test('someone already booked on the trip is skipped, by passport or by ID', async () => {
    const first = await createBooking(db, registration({ lead: person({ passport_no: 'A12345678', qid: '28581800123' }) }), NOW)
    expect(first.ok).toBe(true)
    const r = await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row(), row({ name_ar: 'سامي', qid: '', passport_no: 'B1112223' })] }, staff, NOW)
    expect(r).toMatchObject({ ok: true, created: 1, skipped: [{ line: 2, name_ar: 'خالد سمير', reason: 'محجوز في هذه الرحلة' }] })
  })

  test('two people with no passport and no ID are both imported, not treated as duplicates', async () => {
    const r = await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row({ qid: '', passport_no: '' }), row({ name_ar: 'سامي', qid: '', passport_no: '' })] }, staff, NOW)
    expect(r).toMatchObject({ ok: true, created: 2 })
  })

  test('refuses the whole list when the trip has fewer seats than people', async () => {
    const rows = Array.from({ length: 99 }, (_, i) => row({ line: i + 2, qid: '', passport_no: `P${100000 + i}` }))
    const r = await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows }, staff, NOW)
    expect(r).toEqual({ ok: false, error: 'trip_full', seatsLeft: 98 })
    expect(await seatsTaken(db, TRIP_ID)).toBe(0)
  })

  test('visa only needs no seats', async () => {
    const r = await importBookings(db, { tripId: TRIP_ID, service: 'visa_only', rows: [row()] }, staff, NOW)
    expect(r).toMatchObject({ ok: true, created: 1 })
    expect(await seatsTaken(db, TRIP_ID)).toBe(0)
  })

  test('a child known from the ID year pays the child price', async () => {
    await db.run(`INSERT INTO trip_child_bands (id, trip_id, label, under_age, price_no_visa, price_with_visa, takes_seat) VALUES ('b1', ?, 'طفل', 12, 300, 700, 1)`, TRIP_ID)
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row({ qid: '31881800123', passport_no: 'C1234567' })] }, staff, NOW)
    expect(await db.first('SELECT amount FROM bookings')).toEqual({ amount: 300 })
  })

  test('the import is written to the activity log', async () => {
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row()] }, staff, NOW)
    expect(await db.first('SELECT action, detail FROM audit_log WHERE action = ?', 'booking.imported')).toEqual({ action: 'booking.imported', detail: JSON.stringify({ trip: TRIP_ID, created: 1, skipped: 0 }) })
  })
})

describe('imported bookings later on', () => {
  test('one with no passport can be reopened while another without a passport is on the trip', async () => {
    const { cancelBooking, reopenBooking } = await import('@/lib/admin')
    await importBookings(db, { tripId: TRIP_ID, service: 'trip', rows: [row({ qid: '', passport_no: '' }), row({ name_ar: 'سامي', qid: '', passport_no: '' })] }, staff, NOW)
    const [first] = await db.all<{ id: string }>('SELECT id FROM bookings ORDER BY number')
    await cancelBooking(db, first.id, staff, 'تجربة')
    expect(await reopenBooking(db, first.id, staff, NOW)).toEqual({ ok: true })
  })
})
