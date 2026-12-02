import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { addRoom, assignBus, assignRoom, autoAssignBuses, autoAssignRooms, deleteRoom, roomingBoard, suggestRooms, type RoomKind } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { cardRows } from '@/lib/admin'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
let n = 0
const someone = (overrides = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...overrides }) }
async function book(lead = {}, companions: object[] = []) {
  const r = await createBooking(db, registration({ lead: someone(lead), companions: companions.map((c) => someone({ relation: 'زوجة', phone: '', ...c })) }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return r
}
const room = async (label: string, kind: RoomKind, capacity = 4) => {
  const r = await addRoom(db, TRIP_ID, { label, kind, capacity }, staffId)
  if (!r.ok) throw new Error(r.error)
  return r.id
}

beforeEach(async () => {
  n = 0
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('rooms', () => {
  test('a room is added once per label and removed only when empty', async () => {
    const id = await room('412', 'men')
    expect(await addRoom(db, TRIP_ID, { label: ' 412 ', kind: 'women', capacity: 4 }, staffId)).toEqual({ ok: false, error: 'label_taken' })
    expect(await addRoom(db, TRIP_ID, { label: '', kind: 'men', capacity: 4 }, staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await addRoom(db, TRIP_ID, { label: '5', kind: 'men', capacity: 11 }, staffId)).toEqual({ ok: false, error: 'invalid' })
    const b = await book()
    await assignRoom(db, [b.pilgrims[0].id], id, staffId)
    expect(await deleteRoom(db, id, staffId)).toEqual({ ok: false, error: 'occupied' })
    await assignRoom(db, [b.pilgrims[0].id], null, staffId)
    expect(await deleteRoom(db, id, staffId)).toEqual({ ok: true })
  })
  test('a room takes no more than its beds, and a men’s room takes no women', async () => {
    const small = await room('1', 'men', 1)
    const a = await book(); const b = await book(); const w = await book({ gender: 'female' })
    expect(await assignRoom(db, [a.pilgrims[0].id], small, staffId)).toEqual({ ok: true })
    expect(await assignRoom(db, [b.pilgrims[0].id], small, staffId)).toEqual({ ok: false, error: 'full' })
    const men = await room('2', 'men')
    expect(await assignRoom(db, [w.pilgrims[0].id], men, staffId)).toEqual({ ok: false, error: 'gender' })
    const family = await room('3', 'family')
    expect(await assignRoom(db, [w.pilgrims[0].id, b.pilgrims[0].id], family, staffId)).toEqual({ ok: true })
    // moving someone already in the room does not count twice
    expect(await assignRoom(db, [a.pilgrims[0].id], small, staffId)).toEqual({ ok: true })
  })
  test('the board shows each room with its people, and who is still unplaced', async () => {
    const id = await room('412', 'men')
    const a = await book(); const b = await book()
    await assignRoom(db, [a.pilgrims[0].id], id, staffId)
    const board = await roomingBoard(db, TRIP_ID)
    expect(board.rooms).toMatchObject([{ label: '412', kind: 'men', capacity: 4, people: [{ pilgrim_id: a.pilgrims[0].id }] }])
    expect(board.unplaced.map((p) => p.pilgrim_id)).toEqual([b.pilgrims[0].id])
    expect((await cardRows(db, { tripId: TRIP_ID })).find((c) => c.pilgrim_id === a.pilgrims[0].id)).toMatchObject({ room_no: '412' })
  })
})

describe('suggestRooms', () => {
  const p = (id: string, booking: string, gender: 'male' | 'female' | '') => ({ pilgrim_id: id, booking_id: booking, gender })
  test('someone whose gender is not known yet is not placed', () => {
    expect(suggestRooms([p('x', 'b1', ''), p('m', 'b2', 'male')], [r('M', 'men', 4), r('W', 'women', 4), r('F', 'family', 4)])).toEqual({ m: 'M' })
  })
  const r = (id: string, kind: RoomKind, capacity: number, used = 0) => ({ id, kind, capacity, used })
  test('keeps a family together in a family room and puts singles with their own gender', () => {
    const plan = suggestRooms(
      [p('h', 'fam', 'male'), p('w', 'fam', 'female'), p('m1', 'b1', 'male'), p('m2', 'b2', 'male'), p('f1', 'b3', 'female')],
      [r('M', 'men', 4), r('W', 'women', 4), r('F', 'family', 4)])
    expect(plan).toEqual({ h: 'F', w: 'F', m1: 'M', m2: 'M', f1: 'W' })
  })
  test('leaves out whoever does not fit rather than breaking a rule', () => {
    const plan = suggestRooms([p('h', 'fam', 'male'), p('w', 'fam', 'female'), p('m1', 'b1', 'male'), p('m2', 'b2', 'male')], [r('M', 'men', 2, 1), r('F', 'family', 1)])
    expect(plan).toEqual({ m1: 'M' })
  })
  test('friends of one gender booked together share a room', () => {
    const plan = suggestRooms([p('a', 'g', 'male'), p('b', 'g', 'male'), p('c', 'x', 'male')], [r('M1', 'men', 2, 1), r('M2', 'men', 2)])
    expect(plan).toEqual({ a: 'M2', b: 'M2', c: 'M1' })
  })
})

describe('buses', () => {
  test('a booking rides one bus, within the seats', async () => {
    await db.run('UPDATE trips SET buses = 2, seats_per_bus = 2 WHERE id = ?', TRIP_ID)
    const fam = await book({}, [{ gender: 'female' }]); const solo = await book()
    expect(await assignBus(db, fam.bookingId, 1, staffId)).toEqual({ ok: true })
    expect(await assignBus(db, solo.bookingId, 1, staffId)).toEqual({ ok: false, error: 'full' })
    expect(await assignBus(db, solo.bookingId, 3, staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await assignBus(db, solo.bookingId, 2, staffId)).toEqual({ ok: true })
    const board = await roomingBoard(db, TRIP_ID)
    expect(board.buses.map((b) => [b.no, b.seats, b.capacity, b.bookings.length])).toEqual([[1, 2, 2, 1], [2, 1, 2, 1]])
    expect(board.unbussed).toEqual([])
    expect((await cardRows(db, { tripId: TRIP_ID })).map((c) => c.bus_no)).toEqual(['1', '1', '2'])
  })
  test('automatic placement fills rooms and buses and reports who is left', async () => {
    await room('M', 'men', 2); await room('F', 'family', 2)
    await book({}, [{ gender: 'female' }]); await book(); await book()
    await db.run('UPDATE trips SET buses = 1, seats_per_bus = 3 WHERE id = ?', TRIP_ID)
    expect(await autoAssignRooms(db, TRIP_ID, staffId)).toEqual({ placed: 4, left: 0 })
    expect(await autoAssignBuses(db, TRIP_ID, staffId)).toEqual({ placed: 3, left: 1 })
    const board = await roomingBoard(db, TRIP_ID)
    expect(board.unplaced).toEqual([])
    expect(board.unbussed).toHaveLength(1)
  })
})
