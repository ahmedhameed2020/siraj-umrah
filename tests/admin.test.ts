import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, getBookingDetail, listBookings, markPaid, recordPayment, setBookingAmount, setBookingRoom, setTripHoldHours, toCsv, exportRows, tripStats } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { seatsTaken } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
let family: string
let single: string
let visa: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
  const book = async (overrides: Parameters<typeof registration>[0]) => {
    const r = await createBooking(db, registration(overrides), NOW)
    if (!r.ok) throw new Error(r.error)
    return r.bookingId
  }
  family = await book({ companions: [person({ name_ar: 'يوسف محمد', passport_no: passportNo(1), relation: 'ابن' })] })
  single = await book({ service: 'trip', lead: person({ name_ar: 'خالد سعيد', passport_no: passportNo(2), phone: '+97466600111' }) })
  visa = await book({ service: 'visa_only', roomType: undefined, lead: person({ name_ar: 'عمر حسن', passport_no: passportNo(3) }) })
})

describe('listBookings', () => {
  test('sorts by name, by what is left to pay, or newest first', async () => {
    const a = await createBooking(db, registration({ lead: person({ name_ar: 'يوسف', passport_no: passportNo(71), qid: '28481800771' }) }), NOW)
    const b = await createBooking(db, registration({ lead: person({ name_ar: 'أحمد', passport_no: passportNo(72), qid: '28481800772' }) }), new Date(NOW.getTime() + 60_000))
    if (!a.ok || !b.ok) throw new Error('book')
    await recordPayment(db, b.bookingId, 1000, 'cash', staffId, NOW)
    const ids = async (sort?: 'name' | 'due' | 'new') => (await listBookings(db, TRIP_ID, { sort })).map((r) => r.id).filter((id) => id === a.bookingId || id === b.bookingId)
    expect(await ids()).toEqual([b.bookingId, a.bookingId])
    expect(await ids('name')).toEqual([b.bookingId, a.bookingId])
    expect(await ids('due')).toEqual([a.bookingId, b.bookingId])
  })
  test('lists every booking of the trip with its lead pilgrim, newest first', async () => {
    const rows = await listBookings(db, TRIP_ID)
    expect(rows).toHaveLength(3)
    expect(rows.find((r) => r.id === family)).toMatchObject({ number: 'SH-1218-001', lead_name: 'محمد أحمد عبد الله', people_count: 2, amount: 2050, status: 'pending' })
  })
  test('search matches a name, a phone number or a booking number', async () => {
    expect((await listBookings(db, TRIP_ID, { q: 'خالد' })).map((r) => r.id)).toEqual([single])
    expect((await listBookings(db, TRIP_ID, { q: '66600111' })).map((r) => r.id)).toEqual([single])
    expect((await listBookings(db, TRIP_ID, { q: 'vs-1218' })).map((r) => r.id)).toEqual([visa])
    expect((await listBookings(db, TRIP_ID, { q: 'يوسف' })).map((r) => r.id)).toEqual([family])
  })
  test('can be narrowed to one status', async () => {
    await markPaid(db, single, staffId, NOW)
    expect((await listBookings(db, TRIP_ID, { status: 'paid' })).map((r) => r.id)).toEqual([single])
  })
})

describe('markPaid', () => {
  test('marks the booking paid, records the payment and writes the audit log', async () => {
    expect(await markPaid(db, family, staffId, NOW)).toEqual({ ok: true })
    expect(await db.first('SELECT status, hold_until FROM bookings WHERE id = ?', family)).toEqual({ status: 'paid', hold_until: null })
    expect(await db.first('SELECT amount, method, status, decided_by FROM payments WHERE booking_id = ?', family)).toEqual({ amount: 2050, method: 'fawran', status: 'confirmed', decided_by: staffId })
    expect(await db.first('SELECT action, entity_id, staff_id FROM audit_log')).toEqual({ action: 'booking.payment', entity_id: family, staff_id: staffId })
  })
  test('a booking with no agreed amount cannot be marked paid', async () => {
    expect(await markPaid(db, visa, staffId, NOW)).toEqual({ ok: false, error: 'no_amount' })
  })
  test('doing it twice does not record a second payment', async () => {
    await markPaid(db, family, staffId, NOW)
    expect(await markPaid(db, family, staffId, NOW)).toEqual({ ok: false, error: 'not_open' })
    expect(await db.first('SELECT COUNT(*) AS n FROM payments')).toEqual({ n: 1 })
  })
})

describe('setBookingAmount', () => {
  test('sets the amount with a reason and logs the old and new figures', async () => {
    expect(await setBookingAmount(db, visa, 450, staffId, 'سعر التأشيرة المتفق عليه')).toEqual({ ok: true })
    expect(await db.first('SELECT amount FROM bookings WHERE id = ?', visa)).toEqual({ amount: 450 })
    const log = await db.first<{ detail: string }>("SELECT detail FROM audit_log WHERE action = 'booking.amount'")
    expect(JSON.parse(log!.detail)).toEqual({ from: null, to: 450, note: 'سعر التأشيرة المتفق عليه' })
  })
  test('needs a reason and a sensible figure', async () => {
    expect(await setBookingAmount(db, family, 1900, staffId, ' ')).toEqual({ ok: false, error: 'invalid' })
    expect(await setBookingAmount(db, family, -5, staffId, 'خصم')).toEqual({ ok: false, error: 'invalid' })
  })
  test('a paid booking keeps its amount', async () => {
    await markPaid(db, family, staffId, NOW)
    expect(await setBookingAmount(db, family, 100, staffId, 'خصم')).toEqual({ ok: false, error: 'not_open' })
  })
})

describe('setBookingRoom', () => {
  test('the office assigns a room the trip offers, even after payment, and it is logged', async () => {
    await markPaid(db, single, staffId, NOW)
    expect(await setBookingRoom(db, single, 'quint', staffId)).toEqual({ ok: true })
    expect(await db.first('SELECT room_type, amount FROM bookings WHERE id = ?', single)).toEqual({ room_type: 'quint', amount: 575 })
    expect(await db.first("SELECT detail FROM audit_log WHERE action = 'booking.room'")).toEqual({ detail: JSON.stringify({ from: 'quad', to: 'quint' }) })
  })
  test('a room the trip does not offer, a visa-only request or a cancelled booking is refused', async () => {
    expect(await setBookingRoom(db, single, 'double', staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await setBookingRoom(db, visa, 'quad', staffId)).toEqual({ ok: false, error: 'invalid' })
    await cancelBooking(db, family, staffId, 'طلب المعتمر')
    expect(await setBookingRoom(db, family, 'quint', staffId)).toEqual({ ok: false, error: 'not_open' })
  })
})

describe('cancelBooking', () => {
  test('frees the seats and is logged with its reason', async () => {
    expect(await seatsTaken(db, TRIP_ID)).toBe(3)
    expect(await cancelBooking(db, family, staffId, 'طلب المعتمر')).toEqual({ ok: true })
    expect(await seatsTaken(db, TRIP_ID)).toBe(1)
    expect(await db.first("SELECT detail FROM audit_log WHERE action = 'booking.cancelled'")).toEqual({ detail: JSON.stringify({ note: 'طلب المعتمر' }) })
  })
})

describe('tripStats', () => {
  test('counts seats, people and money by state', async () => {
    await markPaid(db, single, staffId, NOW)
    expect(await tripStats(db, TRIP_ID)).toEqual({ seats: 3, bookings: 3, people: 4, paid: 1, waiting: 2, collected: 575, due: 2050 })
  })
})

describe('getBookingDetail', () => {
  test('returns the booking with its pilgrims, lead first', async () => {
    const detail = await getBookingDetail(db, family)
    expect(detail?.booking.number).toBe('SH-1218-001')
    expect(detail?.pilgrims.map((p) => p.name_ar)).toEqual(['محمد أحمد عبد الله', 'يوسف محمد'])
  })
  test('is null for an unknown id', async () => {
    expect(await getBookingDetail(db, 'nope')).toBeNull()
  })
})

describe('export', () => {
  test('one row per pilgrim, and the CSV opens correctly in Excel', async () => {
    const rows = await exportRows(db, TRIP_ID)
    expect(rows).toHaveLength(4)
    const csv = toCsv(rows)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.split('\r\n')[0]).toContain('رقم الحجز')
    expect(csv).toContain('SH-1218-001')
  })
  test('cells that could run as a formula or break a column are made safe', () => {
    const csv = toCsv([{ 'الاسم': '=HYPERLINK("x")', 'ملاحظة': 'a,b "c"' }])
    expect(csv.split('\r\n')[1]).toBe(`"'=HYPERLINK(""x"")","a,b ""c"""`)
  })
})

describe('recordPayment', () => {
  test('a deposit keeps the booking open, secures the seat and shows what is left', async () => {
    expect(await recordPayment(db, family, 500, 'cash', staffId, NOW, 'عربون')).toEqual({ ok: true })
    expect(await db.first('SELECT status, hold_until FROM bookings WHERE id = ?', family)).toEqual({ status: 'pending', hold_until: null })
    const detail = await getBookingDetail(db, family)
    expect(detail).toMatchObject({ paid: 500, remaining: 1550 })
    expect(detail?.payments.map((p) => [p.amount, p.method, p.note])).toEqual([[500, 'cash', 'عربون']])
    expect((await listBookings(db, TRIP_ID)).find((r) => r.id === family)).toMatchObject({ paid: 500 })
  })
  test('the payment that completes the amount marks the booking paid', async () => {
    await recordPayment(db, family, 500, 'cash', staffId, NOW)
    expect(await recordPayment(db, family, 1550, 'fawran', staffId, NOW)).toEqual({ ok: true })
    expect(await db.first('SELECT status FROM bookings WHERE id = ?', family)).toEqual({ status: 'paid' })
    expect(await db.first("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'booking.payment'")).toEqual({ n: 2 })
  })
  test('more than what is left, nothing, or a booking with no amount is refused', async () => {
    expect(await recordPayment(db, family, 2051, 'cash', staffId, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await recordPayment(db, family, 0, 'cash', staffId, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await recordPayment(db, visa, 100, 'cash', staffId, NOW)).toEqual({ ok: false, error: 'no_amount' })
    expect(await db.first('SELECT COUNT(*) AS n FROM payments')).toEqual({ n: 0 })
  })
  test('after a deposit, confirming full payment records only what was left', async () => {
    await recordPayment(db, family, 500, 'cash', staffId, NOW)
    expect(await markPaid(db, family, staffId, NOW)).toEqual({ ok: true })
    expect(await db.all('SELECT amount FROM payments WHERE booking_id = ? ORDER BY amount', family)).toEqual([{ amount: 500 }, { amount: 1550 }])
  })
  test('trip totals count deposits as collected and the rest as due', async () => {
    await recordPayment(db, family, 500, 'cash', staffId, NOW)
    expect(await tripStats(db, TRIP_ID)).toMatchObject({ paid: 0, waiting: 3, collected: 500, due: 2125 })
  })
  test('the amount cannot be set below what was already paid, and matching it completes the booking', async () => {
    await recordPayment(db, family, 500, 'cash', staffId, NOW)
    expect(await setBookingAmount(db, family, 400, staffId, 'خصم')).toEqual({ ok: false, error: 'invalid' })
    expect(await setBookingAmount(db, family, 500, staffId, 'خصم مجموعة')).toEqual({ ok: true })
    expect(await db.first('SELECT status, amount FROM bookings WHERE id = ?', family)).toEqual({ status: 'paid', amount: 500 })
  })
})

describe('setTripHoldHours', () => {
  test('an admin sets the payment deadline or removes it, and it is logged', async () => {
    expect(await setTripHoldHours(db, TRIP_ID, 72, staffId)).toEqual({ ok: true })
    expect(await db.first('SELECT hold_hours FROM trips')).toEqual({ hold_hours: 72 })
    expect(await setTripHoldHours(db, TRIP_ID, null, staffId)).toEqual({ ok: true })
    expect(await db.first('SELECT hold_hours FROM trips')).toEqual({ hold_hours: null })
    expect(await db.first("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'trip.hold_hours'")).toEqual({ n: 2 })
  })
  test('a nonsense value is refused', async () => {
    expect(await setTripHoldHours(db, TRIP_ID, 0, staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await setTripHoldHours(db, TRIP_ID, 5000, staffId)).toEqual({ ok: false, error: 'invalid' })
  })
})
