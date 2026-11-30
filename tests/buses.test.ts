import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { assignBus } from '@/lib/rooms'
import { addBus, autoSeats, busManifest, busesView, removeLastBus, saveBusInfo, setSeat } from '@/lib/buses'
import { checkIn } from '@/lib/boarding'
import { cancelBooking } from '@/lib/admin'
import { createFirstAdmin } from '@/lib/staff'
import { getTrip } from '@/lib/trips'
import { capacity } from '@/lib/rules'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
let n = 0
const someone = (o = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...o }) }
async function book(companions: object[] = []) {
  const r = await createBooking(db, registration({ lead: someone(), companions: companions.map((c) => someone({ relation: 'زوجة', phone: '', ...c })) }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  const ids = (await db.all<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ? ORDER BY is_lead DESC, rowid', r.bookingId)).map((p) => p.id)
  return { bookingId: r.bookingId, ids }
}
function ok<R extends { ok: boolean }>(r: R): Extract<R, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r))
  return r as Extract<R, { ok: true }>
}

beforeEach(async () => {
  n = 0
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('bus details', () => {
  test('each bus of the trip is listed, with its details once saved', async () => {
    const trip = (await getTrip(db, TRIP_ID))!
    let view = await busesView(db, TRIP_ID)
    expect(view.map((b) => b.no)).toEqual(Array.from({ length: trip.buses }, (_, i) => i + 1))
    expect(view[0]).toMatchObject({ plate: '', driver_name: '', capacity: trip.seats_per_bus, seats: 0, riders: [] })

    ok(await saveBusInfo(db, TRIP_ID, 1, { plate: ' 123456 ', driver_name: 'سالم', driver_phone: '5512 3456', supervisor_name: 'خالد', supervisor_phone: '+974 6612 3456', depart_time: '05:30' }, staffId))
    view = await busesView(db, TRIP_ID)
    expect(view[0]).toMatchObject({ plate: '123456', driver_name: 'سالم', driver_phone: '5512 3456', supervisor_name: 'خالد', supervisor_phone: '+974 6612 3456', depart_time: '05:30' })
  })

  test('details are checked: a bad time or phone is refused, and so is a bus the trip does not have', async () => {
    const blank = { plate: '', driver_name: '', driver_phone: '', supervisor_name: '', supervisor_phone: '', depart_time: '' }
    expect(await saveBusInfo(db, TRIP_ID, 1, { ...blank, depart_time: '25:00' }, staffId)).toEqual({ ok: false, error: 'invalid', fields: ['depart_time'] })
    expect(await saveBusInfo(db, TRIP_ID, 1, { ...blank, driver_phone: '12' }, staffId)).toEqual({ ok: false, error: 'invalid', fields: ['driver_phone'] })
    expect(await saveBusInfo(db, TRIP_ID, 9, blank, staffId)).toEqual({ ok: false, error: 'not_found' })
    ok(await saveBusInfo(db, TRIP_ID, 1, blank, staffId))
  })

  test('a bus is added at the end, and the last one removed only while empty', async () => {
    const before = (await getTrip(db, TRIP_ID))!.buses
    expect(await addBus(db, TRIP_ID, staffId)).toEqual({ ok: true, no: before + 1 })
    expect((await busesView(db, TRIP_ID)).length).toBe(before + 1)
    const { bookingId } = await book()
    ok(await assignBus(db, bookingId, before + 1, staffId))
    expect(await removeLastBus(db, TRIP_ID, staffId)).toEqual({ ok: false, error: 'occupied' })
    ok(await assignBus(db, bookingId, null, staffId))
    ok(await saveBusInfo(db, TRIP_ID, before + 1, { plate: '9', driver_name: '', driver_phone: '', supervisor_name: '', supervisor_phone: '', depart_time: '' }, staffId))
    ok(await removeLastBus(db, TRIP_ID, staffId))
    expect((await getTrip(db, TRIP_ID))!.buses).toBe(before)
    // A re-added bus starts with no details.
    ok(await addBus(db, TRIP_ID, staffId))
    expect((await busesView(db, TRIP_ID)).at(-1)!.plate).toBe('')
  })

  test('the only bus cannot be removed', async () => {
    while ((await getTrip(db, TRIP_ID))!.buses > 1) ok(await removeLastBus(db, TRIP_ID, staffId))
    expect(await removeLastBus(db, TRIP_ID, staffId)).toEqual({ ok: false, error: 'last' })
  })
})

describe('riders and seats', () => {
  test('a bus shows each rider, counts men, women and children, and who has boarded', async () => {
    const { bookingId, ids } = await book([{ gender: 'female', birth_date: '1990-01-01' }, { gender: 'male', birth_date: '2020-05-01', relation: 'ابن' }])
    ok(await assignBus(db, bookingId, 1, staffId))
    await checkIn(db, TRIP_ID, ids[0], 'go', staffId, NOW)
    const bus = (await busesView(db, TRIP_ID))[0]
    expect(bus.riders.map((r) => r.pilgrim_id)).toEqual(ids)
    expect(bus.counts).toEqual({ men: 1, women: 1, children: 1 })
    expect(bus.riders.map((r) => r.go)).toEqual([true, false, false])
    expect(bus.riders[1].phone).toBe(bus.riders[0].phone)
  })

  test('a seat is given once per bus; a rider can move seat or lose it', async () => {
    const a = await book([{}])
    const b = await book()
    ok(await assignBus(db, a.bookingId, 1, staffId)); ok(await assignBus(db, b.bookingId, 1, staffId))
    ok(await setSeat(db, a.ids[0], 1, staffId))
    expect(await setSeat(db, b.ids[0], 1, staffId)).toEqual({ ok: false, error: 'taken' })
    expect(await setSeat(db, b.ids[0], 0, staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await setSeat(db, b.ids[0], 50, staffId)).toEqual({ ok: false, error: 'invalid' })
    ok(await setSeat(db, a.ids[0], 2, staffId))
    ok(await setSeat(db, b.ids[0], 1, staffId))
    ok(await setSeat(db, a.ids[0], null, staffId))
    expect((await busesView(db, TRIP_ID))[0].riders.find((r) => r.pilgrim_id === a.ids[0])!.seat_no).toBeNull()
  })

  test('someone not on a bus has no seat, and changing bus clears the seat', async () => {
    const a = await book()
    expect(await setSeat(db, a.ids[0], 3, staffId)).toEqual({ ok: false, error: 'no_bus' })
    ok(await assignBus(db, a.bookingId, 1, staffId)); ok(await setSeat(db, a.ids[0], 3, staffId))
    ok(await assignBus(db, a.bookingId, 2, staffId))
    expect((await busesView(db, TRIP_ID))[1].riders[0].seat_no).toBeNull()
  })

  test('automatic numbering keeps families side by side and skips seats already taken', async () => {
    const a = await book([{}, {}])
    const b = await book()
    ok(await assignBus(db, a.bookingId, 1, staffId)); ok(await assignBus(db, b.bookingId, 1, staffId))
    ok(await setSeat(db, b.ids[0], 2, staffId))
    expect(await autoSeats(db, TRIP_ID, 1, staffId)).toEqual({ placed: 3 })
    const seats = Object.fromEntries((await busesView(db, TRIP_ID))[0].riders.map((r) => [r.pilgrim_id, r.seat_no]))
    expect([seats[a.ids[0]], seats[a.ids[1]], seats[a.ids[2]]]).toEqual([1, 3, 4])
    expect(seats[b.ids[0]]).toBe(2)
  })

  test('a cancelled booking leaves the bus list and frees its seats', async () => {
    const a = await book()
    ok(await assignBus(db, a.bookingId, 1, staffId)); ok(await setSeat(db, a.ids[0], 5, staffId))
    await cancelBooking(db, a.bookingId, staffId, 'اختبار')
    expect((await busesView(db, TRIP_ID))[0].riders).toEqual([])
    const b = await book()
    ok(await assignBus(db, b.bookingId, 1, staffId))
    ok(await setSeat(db, b.ids[0], 5, staffId))
  })
})

describe('border list', () => {
  test('lists the bus’s riders by seat with what the crossing asks for', async () => {
    const a = await book([{ gender: 'female' }])
    ok(await assignBus(db, a.bookingId, 1, staffId))
    ok(await setSeat(db, a.ids[1], 1, staffId)); ok(await setSeat(db, a.ids[0], 2, staffId))
    const rows = await busManifest(db, TRIP_ID, 1)
    expect(rows.map((r) => r.seat_no)).toEqual([1, 2])
    expect(Object.keys(rows[0]).sort()).toEqual(['birth_date', 'gender', 'name_ar', 'name_en', 'nationality', 'number', 'passport_expiry', 'passport_no', 'phone', 'pilgrim_id', 'seat_no'].sort())
    expect(rows[1].passport_no).toBe(passportNo(1))
  })
})

describe('seats per bus', () => {
  const blank = { plate: '', driver_name: '', driver_phone: '', supervisor_name: '', supervisor_phone: '', depart_time: '' }

  test('a bus can have its own number of seats, and the trip’s seats add up', async () => {
    const trip = (await getTrip(db, TRIP_ID))!
    expect(capacity(trip)).toBe(trip.buses * trip.seats_per_bus)
    ok(await saveBusInfo(db, TRIP_ID, 2, { ...blank, seats: 30 }, staffId))
    const view = await busesView(db, TRIP_ID)
    expect(view.map((b) => b.capacity)).toEqual([trip.seats_per_bus, 30])
    expect(capacity((await getTrip(db, TRIP_ID))!)).toBe(trip.seats_per_bus + 30)
    ok(await saveBusInfo(db, TRIP_ID, 2, { ...blank, seats: null }, staffId))
    expect((await busesView(db, TRIP_ID))[1].capacity).toBe(trip.seats_per_bus)
  })

  test('a smaller bus takes no more riders than its seats, and its seat numbers stop at its size', async () => {
    ok(await saveBusInfo(db, TRIP_ID, 2, { ...blank, seats: 2 }, staffId))
    const family = await book([{}, {}])
    expect(await assignBus(db, family.bookingId, 2, staffId)).toEqual({ ok: false, error: 'full' })
    const one = await book()
    ok(await assignBus(db, one.bookingId, 2, staffId))
    expect(await setSeat(db, one.ids[0], 3, staffId)).toEqual({ ok: false, error: 'invalid' })
    ok(await setSeat(db, one.ids[0], 2, staffId))
  })

  test('a bus cannot shrink below its riders or a seat already numbered', async () => {
    const one = await book([{}])
    ok(await assignBus(db, one.bookingId, 1, staffId))
    expect(await saveBusInfo(db, TRIP_ID, 1, { ...blank, seats: 1 }, staffId)).toEqual({ ok: false, error: 'invalid', fields: ['seats'] })
    ok(await setSeat(db, one.ids[0], 10, staffId))
    expect(await saveBusInfo(db, TRIP_ID, 1, { ...blank, seats: 9 }, staffId)).toEqual({ ok: false, error: 'invalid', fields: ['seats'] })
    ok(await saveBusInfo(db, TRIP_ID, 1, { ...blank, seats: 10 }, staffId))
    expect(await saveBusInfo(db, TRIP_ID, 1, { ...blank, seats: 0 }, staffId)).toEqual({ ok: false, error: 'invalid', fields: ['seats'] })
  })
})
