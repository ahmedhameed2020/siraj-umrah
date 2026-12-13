import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { deleteChildBand, listTrips, pickTrip, saveChildBand, saveTrip, tripState, type TripInput } from '@/lib/tripAdmin'
import { getPriceTable, getTrip, listOpenTrips } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string

const trip = (overrides: Partial<TripInput> = {}): TripInput => ({
  name: 'عمرة شعبان', depart_date: '2027-01-21', return_date: '2027-01-30', register_until: '2027-01-14', buses: 1, seats_per_bus: 49,
  hotel: 'الرابح', visits_madinah: true, price_no_visa: 600, price_with_visa: 1050, rooms: ['quad', 'quint'], hold_hours: null, status: 'open', ...overrides,
})

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('saveTrip', () => {
  test('a new trip appears on the site with its price for every room kind it uses', async () => {
    const result = await saveTrip(db, trip(), staffId)
    if (!result.ok) throw new Error(result.error)
    expect((await listOpenTrips(db, '2026-12-01')).map((t) => t.id)).toEqual([TRIP_ID, result.id])
    expect(await getTrip(db, result.id)).toMatchObject({ name: 'عمرة شعبان', hotel: 'الرابح', hold_hours: null, status: 'open', price_no_visa: 600 })
    expect((await getPriceTable(db, result.id)).rooms.map((r) => [r.room_type, r.price_no_visa, r.price_with_visa]).sort()).toEqual([['quad', 600, 1050], ['quint', 600, 1050]])
    expect(await db.first("SELECT action, entity_id FROM audit_log WHERE entity = 'trip'")).toEqual({ action: 'trip.created', entity_id: result.id })
  })
  test('editing changes the price for new bookings and the rooms on offer', async () => {
    expect(await saveTrip(db, trip({ name: 'عمرة إجازة نصف العام', depart_date: '2026-12-18', return_date: '2026-12-28', register_until: '2026-12-10', buses: 2, hotel: 'الأرض المتميزة', price_no_visa: 650, price_with_visa: 1100, rooms: ['quad'] }), staffId, TRIP_ID)).toMatchObject({ ok: true, id: TRIP_ID })
    expect((await getPriceTable(db, TRIP_ID)).rooms).toEqual([{ room_type: 'quad', price_no_visa: 650, price_with_visa: 1100 }])
    const booked = await createBooking(db, registration(), NOW)
    expect(booked).toMatchObject({ ok: true, amount: 1100 })
  })
  test('nonsense is refused, naming the fields', async () => {
    const r = await saveTrip(db, trip({ name: ' ', return_date: '2027-01-10', register_until: '2027-02-01', buses: 0, price_no_visa: -1, rooms: [] }), staffId)
    expect(r).toMatchObject({ ok: false, error: 'invalid' })
    if (!r.ok && r.error === 'invalid') expect(Object.keys(r.fields).sort()).toEqual(['buses', 'name', 'price_no_visa', 'register_until', 'return_date', 'rooms'])
  })
  test('a price with the visa lower than the price without it is refused', async () => {
    const r = await saveTrip(db, trip({ price_no_visa: 1050, price_with_visa: 600 }), staffId)
    expect(r).toMatchObject({ ok: false, error: 'invalid', fields: { price_with_visa: expect.any(String) } })
    expect(await saveTrip(db, trip({ price_no_visa: 600, price_with_visa: 600 }), staffId)).toMatchObject({ ok: true })
  })
  test('two trips cannot leave on the same day', async () => {
    expect(await saveTrip(db, trip({ depart_date: '2026-12-18', return_date: '2026-12-28', register_until: '2026-12-10' }), staffId)).toEqual({ ok: false, error: 'date_taken' })
  })
  test('the buses cannot be cut below the seats already booked', async () => {
    for (let i = 0; i < 3; i++) await createBooking(db, registration({ lead: person({ passport_no: passportNo(i) }) }), NOW)
    const r = await saveTrip(db, trip({ depart_date: '2026-12-18', return_date: '2026-12-28', register_until: '2026-12-10', buses: 1, seats_per_bus: 2 }), staffId, TRIP_ID)
    expect(r).toEqual({ ok: false, error: 'capacity' })
  })
  test('the trip remembers when its pilgrims pay, and keeps it when an edit does not say', async () => {
    const created = await saveTrip(db, trip({ pay_timing: 'deposit' }), staffId)
    if (!created.ok) throw new Error(created.error)
    expect((await getTrip(db, created.id))!.pay_timing).toBe('deposit')
    await saveTrip(db, trip({ hotel: 'آخر' }), staffId, created.id)
    expect((await getTrip(db, created.id))!.pay_timing).toBe('deposit')
    expect(await saveTrip(db, trip({ pay_timing: 'never' as never }), staffId, created.id)).toMatchObject({ ok: false, error: 'invalid' })
  })
  test('a draft stays off the site until it is opened', async () => {
    const result = await saveTrip(db, trip({ status: 'draft' }), staffId)
    if (!result.ok) throw new Error(result.error)
    expect((await listOpenTrips(db, '2026-12-01')).map((t) => t.id)).toEqual([TRIP_ID])
  })
})

describe('booking numbers across trips', () => {
  test('a trip on the same day next year continues the numbering instead of clashing', async () => {
    await createBooking(db, registration(), NOW)
    await db.run("UPDATE trips SET status = 'closed' WHERE id = ?", TRIP_ID)
    const next = await saveTrip(db, trip({ depart_date: '2027-12-18', return_date: '2027-12-28', register_until: '2027-12-10' }), staffId)
    if (!next.ok) throw new Error(next.error)
    const booked = await createBooking(db, registration({ tripId: next.id, lead: person({ passport_expiry: '2032-01-01' }) }), new Date('2027-11-01T10:00:00Z'))
    expect(booked).toMatchObject({ ok: true, number: 'SH-1218-002' })
  })
})

describe('child age bands', () => {
  test('an admin adds a band, changes it and removes it', async () => {
    expect(await saveChildBand(db, TRIP_ID, { label: 'رضيع', under_age: 2, price_no_visa: 0, price_with_visa: 300, takes_seat: false }, staffId)).toMatchObject({ ok: true })
    expect(await saveChildBand(db, TRIP_ID, { label: 'رضيع', under_age: 2, price_no_visa: 100, price_with_visa: 350, takes_seat: false }, staffId)).toMatchObject({ ok: true })
    const table = await getPriceTable(db, TRIP_ID)
    expect(table.childBands).toEqual([{ under_age: 2, price_no_visa: 100, price_with_visa: 350, takes_seat: 0 }])
    const band = await db.first<{ id: string }>('SELECT id FROM trip_child_bands')
    expect(await deleteChildBand(db, TRIP_ID, band!.id, staffId)).toEqual({ ok: true })
    expect((await getPriceTable(db, TRIP_ID)).childBands).toEqual([])
  })
  test('an age outside 1–17 or a negative price is refused', async () => {
    expect(await saveChildBand(db, TRIP_ID, { label: 'طفل', under_age: 18, price_no_visa: 100, price_with_visa: 100, takes_seat: true }, staffId)).toMatchObject({ ok: false, error: 'invalid' })
    expect(await saveChildBand(db, TRIP_ID, { label: '', under_age: 5, price_no_visa: -1, price_with_visa: 100, takes_seat: true }, staffId)).toMatchObject({ ok: false, error: 'invalid' })
  })
  test('a child never pays more than an adult on the same trip', async () => {
    const adult = (await getTrip(db, TRIP_ID))!
    expect(await saveChildBand(db, TRIP_ID, { label: 'طفل', under_age: 12, price_no_visa: adult.price_no_visa + 1, price_with_visa: 100, takes_seat: true }, staffId)).toMatchObject({ ok: false, error: 'invalid' })
    expect(await saveChildBand(db, TRIP_ID, { label: 'طفل', under_age: 12, price_no_visa: 100, price_with_visa: adult.price_with_visa + 1, takes_seat: true }, staffId)).toMatchObject({ ok: false, error: 'invalid' })
    expect(await saveChildBand(db, TRIP_ID, { label: 'طفل', under_age: 12, price_no_visa: adult.price_no_visa, price_with_visa: adult.price_with_visa, takes_seat: true }, staffId)).toMatchObject({ ok: true })
  })
})

describe('tripState', () => {
  const t = (o: Partial<{ status: 'draft' | 'open' | 'full' | 'closed'; return_date: string; register_until: string }> = {}) => ({ status: 'open' as const, return_date: '2026-12-28', register_until: '2026-12-10', ...o })
  test('the list and the trip page agree on what a trip is today', () => {
    expect(tripState(t(), '2026-12-05')).toBe('open')
    expect(tripState(t(), '2026-12-13')).toBe('registration_over')
    expect(tripState(t(), '2026-12-29')).toBe('ended')
    expect(tripState(t({ status: 'draft' }), '2026-12-29')).toBe('draft')
    expect(tripState(t({ status: 'closed' }), '2026-12-05')).toBe('closed')
    expect(tripState(t({ status: 'full' }), '2026-12-05')).toBe('full')
    expect(tripState(t(), '2026-12-05', { taken: 98, total: 98 })).toBe('full')
    expect(tripState(t(), '2026-12-05', { taken: 97, total: 98 })).toBe('open')
  })
})

describe('listTrips and pickTrip', () => {
  test('lists every trip with its seats, newest departure first', async () => {
    await saveTrip(db, trip(), staffId)
    await createBooking(db, registration(), NOW)
    const trips = await listTrips(db)
    expect(trips.map((t) => [t.depart_date, t.seats_taken, t.capacity])).toEqual([['2027-01-21', 0, 49], ['2026-12-18', 1, 98]])
  })
  test('staff screens show the trip asked for, otherwise the nearest open one, otherwise the latest', async () => {
    const later = await saveTrip(db, trip(), staffId)
    if (!later.ok) throw new Error('later')
    expect((await pickTrip(db, '2026-12-01', later.id))?.id).toBe(later.id)
    expect((await pickTrip(db, '2026-12-01'))?.id).toBe(TRIP_ID)
    await db.run("UPDATE trips SET status = 'closed'")
    expect((await pickTrip(db, '2026-12-01'))?.id).toBe(later.id)
  })
})

