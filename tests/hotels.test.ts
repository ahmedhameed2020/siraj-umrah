import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { addHotel, addRoom, assignRoom, autoAssignRooms, deleteHotel, deleteRoom, listHotels, renameHotel, roomingBoard } from '@/lib/rooms'
import { createFirstAdmin } from '@/lib/staff'
import { saveTrip } from '@/lib/tripAdmin'
import { getTrip } from '@/lib/trips'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let staffId: string
let n = 0
const someone = (o = {}) => { n++; return person({ passport_no: passportNo(n), qid: `2848180${String(n).padStart(4, '0')}`, ...o }) }
async function book() {
  const r = await createBooking(db, registration({ lead: someone() }), NOW)
  if (!r.ok) throw new Error(JSON.stringify(r))
  return (await db.first<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ?', r.bookingId))!.id
}
function ok<R extends { ok: boolean }>(r: R): Extract<R, { ok: true }> {
  if (!r.ok) throw new Error((r as unknown as { error: string }).error)
  return r as Extract<R, { ok: true }>
}

beforeEach(async () => {
  n = 0
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
})

describe('hotels', () => {
  test('every trip starts with its Makkah hotel, named as on the trip', async () => {
    const trip = await getTrip(db, TRIP_ID)
    expect(await listHotels(db, TRIP_ID)).toEqual([expect.objectContaining({ city: 'makkah', name: trip!.hotel, rooms: 0 })])
  })

  test('a new trip gets its Makkah hotel, and renaming the trip’s hotel renames it', async () => {
    const t = { name: 'شعبان', depart_date: '2027-01-21', return_date: '2027-01-30', register_until: '2027-01-14', buses: 1, seats_per_bus: 49, hotel: 'الرابح', visits_madinah: true,
      price_no_visa: 600, price_with_visa: 1050, rooms: ['quad' as const], hold_hours: null, status: 'open' as const }
    const { id } = ok(await saveTrip(db, t, staffId))
    expect((await listHotels(db, id)).map((h) => h.name)).toEqual(['الرابح'])
    ok(await saveTrip(db, { ...t, hotel: 'الأرض المتميزة' }, staffId, id))
    expect((await listHotels(db, id)).map((h) => h.name)).toEqual(['الأرض المتميزة'])
  })

  test('a Madinah hotel is added; a repeated, empty or overlong name is refused', async () => {
    ok(await addHotel(db, TRIP_ID, 'madinah', ' دار الإيمان ', staffId))
    expect((await listHotels(db, TRIP_ID)).map((h) => [h.city, h.name])).toEqual([['makkah', (await getTrip(db, TRIP_ID))!.hotel], ['madinah', 'دار الإيمان']])
    expect(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId)).toEqual({ ok: false, error: 'name_taken' })
    expect(await addHotel(db, TRIP_ID, 'madinah', '  ', staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await addHotel(db, TRIP_ID, 'madinah', 'ف'.repeat(81), staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await addHotel(db, 'nope', 'madinah', 'س', staffId)).toEqual({ ok: false, error: 'not_found' })
  })

  test('the trip’s hotel line follows its Makkah hotels', async () => {
    const [makkah] = await listHotels(db, TRIP_ID)
    ok(await renameHotel(db, makkah.id, 'الرابح', staffId))
    expect((await getTrip(db, TRIP_ID))!.hotel).toBe('الرابح')
    const { id } = ok(await addHotel(db, TRIP_ID, 'makkah', 'الأرض المتميزة', staffId))
    expect((await getTrip(db, TRIP_ID))!.hotel).toBe('الرابح و الأرض المتميزة')
    ok(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId))
    expect((await getTrip(db, TRIP_ID))!.hotel).toBe('الرابح و الأرض المتميزة')
    ok(await deleteHotel(db, id, staffId))
    expect((await getTrip(db, TRIP_ID))!.hotel).toBe('الرابح')
  })

  test('a hotel with rooms cannot be removed, nor the last Makkah hotel', async () => {
    const [makkah] = await listHotels(db, TRIP_ID)
    expect(await deleteHotel(db, makkah.id, staffId)).toEqual({ ok: false, error: 'last' })
    const { id } = ok(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId))
    const room = ok(await addRoom(db, TRIP_ID, { label: '401', kind: 'men', capacity: 4, hotel_id: id }, staffId))
    expect(await deleteHotel(db, id, staffId)).toEqual({ ok: false, error: 'has_rooms' })
    ok(await deleteRoom(db, room.id, staffId))
    ok(await deleteHotel(db, id, staffId))
  })

  test('the same room number can exist in two hotels, but only once in each', async () => {
    const [makkah] = await listHotels(db, TRIP_ID)
    const { id: madinah } = ok(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId))
    ok(await addRoom(db, TRIP_ID, { label: '401', kind: 'men', capacity: 4, hotel_id: makkah.id }, staffId))
    ok(await addRoom(db, TRIP_ID, { label: '401', kind: 'men', capacity: 4, hotel_id: madinah }, staffId))
    expect(await addRoom(db, TRIP_ID, { label: '401', kind: 'men', capacity: 4, hotel_id: madinah }, staffId)).toEqual({ ok: false, error: 'label_taken' })
    expect(await addRoom(db, TRIP_ID, { label: '9', kind: 'men', capacity: 4, hotel_id: 'other' }, staffId)).toEqual({ ok: false, error: 'not_found' })
  })

  test('a pilgrim keeps a room in Makkah and another in Madinah; each board shows its own hotel', async () => {
    const [makkah] = await listHotels(db, TRIP_ID)
    const { id: madinah } = ok(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId))
    const mRoom = ok(await addRoom(db, TRIP_ID, { label: '401', kind: 'men', capacity: 4, hotel_id: makkah.id }, staffId))
    const dRoom = ok(await addRoom(db, TRIP_ID, { label: '12', kind: 'men', capacity: 4, hotel_id: madinah }, staffId))
    const pilgrim = await book()

    ok(await assignRoom(db, [pilgrim], mRoom.id, staffId))
    let board = await roomingBoard(db, TRIP_ID, madinah)
    expect(board.hotel?.id).toBe(madinah)
    expect(board.rooms.map((r) => r.label)).toEqual(['12'])
    expect(board.unplaced.map((p) => p.pilgrim_id)).toEqual([pilgrim])

    ok(await assignRoom(db, [pilgrim], dRoom.id, staffId))
    board = await roomingBoard(db, TRIP_ID, madinah)
    expect(board.unplaced).toEqual([])
    expect(board.rooms[0].people.map((p) => p.pilgrim_id)).toEqual([pilgrim])
    expect((await roomingBoard(db, TRIP_ID, makkah.id)).rooms[0].people.map((p) => p.pilgrim_id)).toEqual([pilgrim])

    ok(await assignRoom(db, [pilgrim], null, staffId, 'madinah'))
    expect((await roomingBoard(db, TRIP_ID, madinah)).unplaced.map((p) => p.pilgrim_id)).toEqual([pilgrim])
    expect((await roomingBoard(db, TRIP_ID, makkah.id)).unplaced).toEqual([])
  })

  test('someone in one Makkah hotel is not waiting for a room in the other', async () => {
    const [first] = await listHotels(db, TRIP_ID)
    const { id: second } = ok(await addHotel(db, TRIP_ID, 'makkah', 'فندق ثانٍ', staffId))
    const room = ok(await addRoom(db, TRIP_ID, { label: '1', kind: 'men', capacity: 4, hotel_id: first.id }, staffId))
    const pilgrim = await book()
    ok(await assignRoom(db, [pilgrim], room.id, staffId))
    expect((await roomingBoard(db, TRIP_ID, second)).unplaced).toEqual([])
  })

  test('automatic placement fills only the hotel being worked on', async () => {
    const [makkah] = await listHotels(db, TRIP_ID)
    const { id: madinah } = ok(await addHotel(db, TRIP_ID, 'madinah', 'دار الإيمان', staffId))
    ok(await addRoom(db, TRIP_ID, { label: '401', kind: 'men', capacity: 4, hotel_id: makkah.id }, staffId))
    ok(await addRoom(db, TRIP_ID, { label: '12', kind: 'men', capacity: 4, hotel_id: madinah }, staffId))
    await book(); await book()
    expect(await autoAssignRooms(db, TRIP_ID, staffId, madinah)).toEqual({ placed: 2, left: 0 })
    expect((await roomingBoard(db, TRIP_ID, makkah.id)).unplaced).toHaveLength(2)
    expect((await roomingBoard(db, TRIP_ID, madinah)).unplaced).toHaveLength(0)
  })
})
