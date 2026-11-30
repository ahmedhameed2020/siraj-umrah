import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { addRoom, assignRoom, autoAssignRooms, floorOf, roomingBoard, suggestRooms } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
let n = 0
const someone = (o = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...o }) }
async function book(lead = {}, companions: object[] = []) {
  const r = await createBooking(db, registration({ lead: someone(lead), companions: companions.map((c) => someone({ relation: 'ابن', phone: '', ...c })) }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return r
}
const room = async (label: string, kind: 'men' | 'women' | 'family' = 'men', capacity = 4) => {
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

describe('floors', () => {
  test('a room’s floor is its number without the last two digits', () => {
    expect(floorOf('401')).toBe('4')
    expect(floorOf('1205')).toBe('12')
    expect(floorOf('12')).toBe('')
    expect(floorOf('A-3')).toBe('')
  })
})

describe('who is in the room', () => {
  test('the board marks children and people who need help', async () => {
    await book({ needs_assistance: true }, [{ birth_date: '2019-03-01' }])
    const board = await roomingBoard(db, TRIP_ID)
    expect(board.unplaced.map((p) => [p.child, p.needs_assistance])).toEqual([[false, true], [true, false]])
  })
})

describe('placing many at once', () => {
  test('automatic placement can be kept to chosen bookings and one floor', async () => {
    const a = await book()
    const b = await book()
    await room('201'); await room('401')
    expect(await autoAssignRooms(db, TRIP_ID, staffId, undefined, { bookingIds: [a.bookingId], floor: '4' })).toEqual({ placed: 1, left: 0 })
    const board = await roomingBoard(db, TRIP_ID)
    expect(board.rooms.find((r) => r.label === '401')!.people.map((p) => p.booking_id)).toEqual([a.bookingId])
    expect(board.unplaced.map((p) => p.booking_id)).toEqual([b.bookingId])
  })

  test('several bookings can go into one room together', async () => {
    const a = await book(); const b = await book()
    const id = await room('301')
    const ids = [...a.pilgrims, ...b.pilgrims].map((p) => p.id)
    expect(await assignRoom(db, ids, id, staffId)).toEqual({ ok: true })
    expect((await roomingBoard(db, TRIP_ID)).rooms[0].people).toHaveLength(2)
  })

  test('moving someone to another room takes one step', async () => {
    const a = await book()
    const first = await room('301'); const second = await room('302')
    await assignRoom(db, [a.pilgrims[0].id], first, staffId)
    expect(await assignRoom(db, [a.pilgrims[0].id], second, staffId)).toEqual({ ok: true })
    const board = await roomingBoard(db, TRIP_ID)
    expect(board.rooms.map((r) => [r.label, r.people.length])).toEqual([['301', 0], ['302', 1]])
  })
})

describe('people who need help', () => {
  test('are offered the lowest floor first', () => {
    const plan = suggestRooms(
      [{ pilgrim_id: 'old', booking_id: 'x', gender: 'male', needs_assistance: true }, { pilgrim_id: 'young', booking_id: 'y', gender: 'male' }],
      [{ id: 'high', kind: 'men', capacity: 1, used: 0, label: '901' }, { id: 'low', kind: 'men', capacity: 1, used: 0, label: '101' }],
    )
    expect(plan).toEqual({ old: 'low', young: 'high' })
  })
})
