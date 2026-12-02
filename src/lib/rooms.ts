import type { Db, SqlStatement } from './db'
import { SEAT_HOLDING, getTrip } from './trips'
import { ageOn } from './rules'

export type RoomKind = 'men' | 'women' | 'family'
export const ROOM_KINDS: RoomKind[] = ['men', 'women', 'family']
export const ROOM_KIND_NAMES: Record<RoomKind, string> = { men: 'رجال', women: 'نساء', family: 'عائلة' }

export type City = 'makkah' | 'madinah'
export const CITIES: City[] = ['makkah', 'madinah']
export const CITY_NAMES: Record<City, string> = { makkah: 'مكة المكرمة', madinah: 'المدينة المنورة' }
/** Where each city's room is kept on a pilgrim. */
const COLUMN: Record<City, 'room_id' | 'madinah_room_id'> = { makkah: 'room_id', madinah: 'madinah_room_id' }
export interface Hotel { id: string; city: City; name: string; rooms: number }

/** Leave `hotel_id` out for the trip's first Makkah hotel. */
export interface RoomInput { label: string; kind: RoomKind; capacity: number; hotel_id?: string }
export interface BoardPerson {
  pilgrim_id: string; name_ar: string; gender: 'male' | 'female'; booking_id: string; number: string; lead_name: string; takes_seat: number; room_id: string | null; bus_no: number | null
  /** Under twelve on the day the trip leaves. */
  child: boolean
  needs_assistance: boolean
}

/** The floor of a numbered room: 401 is on floor 4, 1205 on floor 12. Other labels have none. */
export const floorOf = (label: string) => (/^\d{3,}$/.test(label) ? label.slice(0, -2) : '')
export interface BoardRoom { id: string; label: string; kind: RoomKind; capacity: number; people: BoardPerson[] }
export interface BoardBooking { booking_id: string; number: string; lead_name: string; people: number; seats: number }
export interface Board {
  hotels: Hotel[]; hotel: Hotel | null
  rooms: BoardRoom[]; unplaced: BoardPerson[]
  buses: { no: number; seats: number; capacity: number; bookings: BoardBooking[] }[]; unbussed: BoardBooking[]
}
type Fail<E extends string> = { ok: false; error: E }

/** Who needs a bed and a seat: everyone on a live booking that travels with the trip. */
const TRAVELLING = `b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`
const audit = (staffId: string, action: string, entity: string, entityId: string, detail: unknown): SqlStatement => ({
  sql: 'INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)',
  params: [crypto.randomUUID(), staffId, action, entity, entityId, JSON.stringify(detail)],
})
const marks = (n: number) => Array(n).fill('?').join(', ')

export async function listHotels(db: Db, tripId: string): Promise<Hotel[]> {
  return db.all<Hotel>(
    `SELECT h.id, h.city, h.name, (SELECT COUNT(*) FROM rooms WHERE hotel_id = h.id) AS rooms FROM hotels h
     WHERE h.trip_id = ? ORDER BY h.city = 'madinah', h.created_at, h.rowid`, tripId)
}

/** The trip's own hotel line (cards, the public page) names its Makkah hotels. */
const syncTripHotel = (tripId: string): SqlStatement => ({
  sql: `UPDATE trips SET hotel = (SELECT group_concat(name, ' و ') FROM (SELECT name FROM hotels WHERE trip_id = ? AND city = 'makkah' ORDER BY created_at, rowid))
        WHERE id = ? AND EXISTS (SELECT 1 FROM hotels WHERE trip_id = ? AND city = 'makkah')`,
  params: [tripId, tripId, tripId],
})
const hotelName = (name: string) => { const n = name.trim().replace(/\s+/g, ' '); return n && n.length <= 80 ? n : null }

export async function addHotel(db: Db, tripId: string, city: City, name: string, staffId: string): Promise<{ ok: true; id: string } | Fail<'invalid' | 'not_found' | 'name_taken'>> {
  const clean = hotelName(name)
  if (!clean || !CITIES.includes(city)) return { ok: false, error: 'invalid' }
  if (!(await getTrip(db, tripId))) return { ok: false, error: 'not_found' }
  if (await db.first('SELECT 1 FROM hotels WHERE trip_id = ? AND city = ? AND name = ?', tripId, city, clean)) return { ok: false, error: 'name_taken' }
  const id = crypto.randomUUID()
  await db.batch([
    { sql: 'INSERT INTO hotels (id, trip_id, city, name) VALUES (?, ?, ?, ?)', params: [id, tripId, city, clean] },
    syncTripHotel(tripId),
    audit(staffId, 'hotel.added', 'trip', tripId, { city, name: clean }),
  ])
  return { ok: true, id }
}

export async function renameHotel(db: Db, hotelId: string, name: string, staffId: string): Promise<{ ok: true } | Fail<'invalid' | 'not_found' | 'name_taken'>> {
  const clean = hotelName(name)
  if (!clean) return { ok: false, error: 'invalid' }
  const hotel = await db.first<{ trip_id: string; city: City; name: string }>('SELECT trip_id, city, name FROM hotels WHERE id = ?', hotelId)
  if (!hotel) return { ok: false, error: 'not_found' }
  if (clean === hotel.name) return { ok: true }
  if (await db.first('SELECT 1 FROM hotels WHERE trip_id = ? AND city = ? AND name = ?', hotel.trip_id, hotel.city, clean)) return { ok: false, error: 'name_taken' }
  await db.batch([
    { sql: 'UPDATE hotels SET name = ? WHERE id = ?', params: [clean, hotelId] },
    syncTripHotel(hotel.trip_id),
    audit(staffId, 'hotel.renamed', 'trip', hotel.trip_id, { from: hotel.name, to: clean }),
  ])
  return { ok: true }
}

/** Removes a hotel that has no rooms; a trip always keeps at least one Makkah hotel. */
export async function deleteHotel(db: Db, hotelId: string, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'has_rooms' | 'last'>> {
  const hotel = await db.first<{ trip_id: string; city: City; name: string }>('SELECT trip_id, city, name FROM hotels WHERE id = ?', hotelId)
  if (!hotel) return { ok: false, error: 'not_found' }
  if (hotel.city === 'makkah' && Number((await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM hotels WHERE trip_id = ? AND city = 'makkah'`, hotel.trip_id))?.n) <= 1) return { ok: false, error: 'last' }
  const [removed] = await db.batch([
    { sql: 'DELETE FROM hotels WHERE id = ? AND NOT EXISTS (SELECT 1 FROM rooms WHERE hotel_id = ?)', params: [hotelId, hotelId] },
    syncTripHotel(hotel.trip_id),
  ])
  if (!removed.changes) return { ok: false, error: 'has_rooms' }
  await db.batch([audit(staffId, 'hotel.removed', 'trip', hotel.trip_id, { city: hotel.city, name: hotel.name })])
  return { ok: true }
}

const firstHotel = (db: Db, tripId: string) =>
  db.first<{ id: string }>(`SELECT id FROM hotels WHERE trip_id = ? AND city = 'makkah' ORDER BY created_at, rowid`, tripId)

export async function addRoom(db: Db, tripId: string, input: RoomInput, staffId: string): Promise<{ ok: true; id: string } | Fail<'invalid' | 'label_taken' | 'not_found'>> {
  const label = input.label.trim()
  if (!label || label.length > 12 || !ROOM_KINDS.includes(input.kind) || !Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 10) return { ok: false, error: 'invalid' }
  if (!(await getTrip(db, tripId))) return { ok: false, error: 'not_found' }
  const hotelId = input.hotel_id ?? (await firstHotel(db, tripId))?.id
  if (!hotelId || !(await db.first('SELECT 1 FROM hotels WHERE id = ? AND trip_id = ?', hotelId, tripId))) return { ok: false, error: 'not_found' }
  if (await db.first('SELECT 1 FROM rooms WHERE hotel_id = ? AND label = ?', hotelId, label)) return { ok: false, error: 'label_taken' }
  const id = crypto.randomUUID()
  await db.batch([
    { sql: 'INSERT INTO rooms (id, trip_id, hotel_id, label, kind, capacity) VALUES (?, ?, ?, ?, ?, ?)', params: [id, tripId, hotelId, label, input.kind, input.capacity] },
    audit(staffId, 'room.added', 'trip', tripId, { label, kind: input.kind, capacity: input.capacity, hotel: hotelId }),
  ])
  return { ok: true, id }
}

export async function deleteRoom(db: Db, roomId: string, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'occupied'>> {
  const room = await db.first<{ trip_id: string; label: string }>('SELECT trip_id, label FROM rooms WHERE id = ?', roomId)
  if (!room) return { ok: false, error: 'not_found' }
  const occupied = `EXISTS (SELECT 1 FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE (p.room_id = ? OR p.madinah_room_id = ?) AND ${TRAVELLING})`
  const [, , removed] = await db.batch([
    // People on cancelled or expired bookings no longer hold a bed; their old room is let go.
    { sql: `UPDATE pilgrims SET room_id = NULL WHERE room_id = ? AND NOT ${occupied}`, params: [roomId, roomId, roomId] },
    { sql: `UPDATE pilgrims SET madinah_room_id = NULL WHERE madinah_room_id = ? AND NOT ${occupied}`, params: [roomId, roomId, roomId] },
    { sql: `DELETE FROM rooms WHERE id = ? AND NOT ${occupied}`, params: [roomId, roomId, roomId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'room.removed', 'trip', ?, ? WHERE NOT EXISTS (SELECT 1 FROM rooms WHERE id = ?)`,
      params: [crypto.randomUUID(), staffId, room.trip_id, JSON.stringify({ label: room.label }), roomId] },
  ])
  return removed.changes ? { ok: true } : { ok: false, error: 'occupied' }
}

/** Puts pilgrims in a room, or takes them out of their room in `city` when `roomId` is null. All of them move, or none. */
export async function assignRoom(db: Db, pilgrimIds: string[], roomId: string | null, staffId: string, city: City = 'makkah'): Promise<{ ok: true } | Fail<'not_found' | 'full' | 'gender' | 'invalid'>> {
  const ids = [...new Set(pilgrimIds)]
  if (ids.length === 0 || ids.length > 20) return { ok: false, error: 'invalid' }
  const people = await db.all<{ id: string; gender: 'male' | 'female'; trip_id: string }>(
    `SELECT p.id, p.gender, b.trip_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id IN (${marks(ids.length)}) AND ${TRAVELLING}`, ...ids)
  if (people.length !== ids.length) return { ok: false, error: 'not_found' }
  if (roomId === null) {
    if (!CITIES.includes(city)) return { ok: false, error: 'invalid' }
    await db.batch([
      { sql: `UPDATE pilgrims SET ${COLUMN[city]} = NULL WHERE id IN (${marks(ids.length)})`, params: ids },
      ...ids.map((id) => audit(staffId, 'pilgrim.room', 'pilgrim', id, { room: null, city })),
    ])
    return { ok: true }
  }
  const room = await db.first<{ id: string; trip_id: string; label: string; kind: RoomKind; capacity: number; city: City }>(
    'SELECT r.*, h.city FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = ?', roomId)
  if (!room || people.some((p) => p.trip_id !== room.trip_id)) return { ok: false, error: 'not_found' }
  if (room.kind !== 'family' && people.some((p) => !p.gender || (p.gender === 'male') !== (room.kind === 'men'))) return { ok: false, error: 'gender' }
  // The beds are counted inside the update itself, so two staff filling the last bed cannot both succeed.
  const col = COLUMN[room.city]
  const [moved] = await db.batch([
    { sql: `UPDATE pilgrims SET ${col} = ? WHERE id IN (${marks(ids.length)})
            AND (SELECT COUNT(*) FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.${col} = ? AND ${TRAVELLING} AND p.id NOT IN (${marks(ids.length)})) + ? <= ?`,
      params: [roomId, ...ids, roomId, ...ids, ids.length, room.capacity] },
    ...ids.map((id) => ({
      sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'pilgrim.room', 'pilgrim', ?, ? WHERE EXISTS (SELECT 1 FROM pilgrims WHERE id = ? AND ${col} = ?)`,
      params: [crypto.randomUUID(), staffId, id, JSON.stringify({ room: room.label, city: room.city }), id, roomId],
    })),
  ])
  return moved.changes === ids.length ? { ok: true } : { ok: false, error: 'full' }
}

/** Puts a whole booking on a bus (families ride together), or takes it off when `busNo` is null. */
export async function assignBus(db: Db, bookingId: string, busNo: number | null, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'full' | 'invalid'>> {
  const booking = await db.first<{ trip_id: string; seats: number; buses: number; seats_per_bus: number }>(
    `SELECT b.trip_id, (SELECT COUNT(*) FROM pilgrims WHERE booking_id = b.id AND takes_seat = 1) AS seats, t.buses, t.seats_per_bus
     FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ? AND ${TRAVELLING}`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (busNo !== null && (!Number.isInteger(busNo) || busNo < 1 || busNo > booking.buses)) return { ok: false, error: 'invalid' }
  const [moved] = await db.batch([
    busNo === null
      ? { sql: 'UPDATE pilgrims SET bus_no = NULL, seat_no = NULL WHERE booking_id = ?', params: [bookingId] }
      // A seat number belongs to a bus, so changing bus lets it go.
      : { sql: `UPDATE pilgrims SET seat_no = CASE WHEN bus_no IS ? THEN seat_no ELSE NULL END, bus_no = ? WHERE booking_id = ?
                AND (SELECT COUNT(*) FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
                     WHERE b.trip_id = ? AND ${TRAVELLING} AND p.bus_no = ? AND p.takes_seat = 1 AND p.booking_id != ?) + ? <= COALESCE((SELECT seats FROM buses WHERE trip_id = ? AND no = ?), ?)`,
          params: [busNo, busNo, bookingId, booking.trip_id, busNo, bookingId, booking.seats, booking.trip_id, busNo, booking.seats_per_bus] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'booking.bus', 'booking', ?, ?
            WHERE EXISTS (SELECT 1 FROM pilgrims WHERE booking_id = ? AND bus_no IS ?)`,
      params: [crypto.randomUUID(), staffId, bookingId, JSON.stringify({ bus: busNo }), bookingId, busNo] },
  ])
  return moved.changes > 0 ? { ok: true } : { ok: false, error: 'full' }
}

/** Rooms of one hotel (the first Makkah hotel unless `hotelId` names another), and who still needs a room in its city. */
export async function roomingBoard(db: Db, tripId: string, hotelId?: string): Promise<Board> {
  const [trip, hotels] = await Promise.all([getTrip(db, tripId), listHotels(db, tripId)])
  const hotel = hotels.find((h) => h.id === hotelId) ?? hotels[0] ?? null
  const col = COLUMN[hotel?.city ?? 'makkah']
  const [rooms, raw] = await Promise.all([
    db.all<Omit<BoardRoom, 'people'>>('SELECT id, label, kind, capacity FROM rooms WHERE hotel_id = ? ORDER BY length(label), label', hotel?.id ?? ''),
    db.all<Omit<BoardPerson, 'child' | 'needs_assistance'> & { birth_date: string; needs_assistance: number }>(
      `SELECT p.id AS pilgrim_id, p.name_ar, p.gender, p.takes_seat, p.${col} AS room_id, p.bus_no, p.birth_date, p.needs_assistance, b.id AS booking_id, b.number, l.name_ar AS lead_name
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
       WHERE b.trip_id = ? AND ${TRAVELLING} ORDER BY b.number, p.is_lead DESC, p.created_at, p.rowid`, tripId),
  ])
  const depart = trip?.depart_date ?? ''
  const people: BoardPerson[] = raw.map(({ birth_date, needs_assistance, ...p }) => ({ ...p, child: !!depart && ageOn(birth_date, depart) < 12, needs_assistance: !!needs_assistance }))
  const sizes = new Map((await db.all<{ no: number; seats: number }>('SELECT no, seats FROM buses WHERE trip_id = ? AND seats IS NOT NULL', tripId)).map((b) => [b.no, b.seats]))
  const bookings = new Map<string, BoardBooking & { bus: number | null }>()
  for (const p of people) {
    const b = bookings.get(p.booking_id) ?? { booking_id: p.booking_id, number: p.number, lead_name: p.lead_name, people: 0, seats: 0, bus: p.bus_no }
    b.people++; b.seats += p.takes_seat; if (p.bus_no == null) b.bus = null
    bookings.set(p.booking_id, b)
  }
  const strip = ({ bus: _bus, ...b }: BoardBooking & { bus: number | null }): BoardBooking => b
  const all = [...bookings.values()]
  return {
    hotels, hotel,
    rooms: rooms.map((r) => ({ ...r, people: people.filter((p) => p.room_id === r.id) })),
    unplaced: people.filter((p) => !p.room_id),
    buses: Array.from({ length: trip?.buses ?? 0 }, (_, i) => {
      const on = all.filter((b) => b.bus === i + 1)
      return { no: i + 1, seats: on.reduce((n, b) => n + b.seats, 0), capacity: sizes.get(i + 1) ?? trip!.seats_per_bus, bookings: on.map(strip) }
    }),
    unbussed: all.filter((b) => b.bus === null).map(strip),
  }
}

interface Seeker { pilgrim_id: string; booking_id: string; gender: 'male' | 'female' | ''; needs_assistance?: boolean }
interface Space { id: string; kind: RoomKind; capacity: number; used: number; label?: string }

/**
 * Proposes a room for each person without breaking a rule: a mixed family stays whole in a family room,
 * people of one gender go to their own rooms (together when they booked together), and whoever does not fit is left out.
 */
export function suggestRooms(all: Seeker[], rooms: Space[]): Record<string, string> {
  // Whoever's gender is not known yet waits for staff; a guess could put them in the wrong room.
  const people = all.filter((p) => p.gender)
  const left = new Map(rooms.map((r) => [r.id, r.capacity - r.used]))
  const plan: Record<string, string> = {}
  // The tightest room that still fits, so large gaps stay free for large groups.
  // Someone who needs help gets the lowest floor that fits.
  const floor = (r: Space) => Number(floorOf(r.label ?? '') || 0)
  const fit = (kind: RoomKind, size: number, low = false) =>
    rooms.filter((r) => r.kind === kind && left.get(r.id)! >= size)
      .sort((a, b) => (low ? floor(a) - floor(b) : 0) || left.get(a.id)! - left.get(b.id)!)[0]
  const helped = (g: Seeker[]) => g.some((p) => p.needs_assistance)
  const place = (group: Seeker[], room: Space) => { for (const p of group) plan[p.pilgrim_id] = room.id; left.set(room.id, left.get(room.id)! - group.length) }

  const groups = new Map<string, Seeker[]>()
  for (const p of people) groups.set(p.booking_id, [...(groups.get(p.booking_id) ?? []), p])
  const mixed = (g: Seeker[]) => g.some((p) => p.gender !== g[0].gender)
  const ordered = [...groups.values()].sort((a, b) => Number(helped(b)) - Number(helped(a)) || Number(mixed(b)) - Number(mixed(a)) || b.length - a.length)

  const singles: Seeker[] = []
  for (const group of ordered) {
    if (mixed(group)) {
      const room = fit('family', group.length, helped(group))
      if (room) place(group, room)
      continue
    }
    const kind: RoomKind = group[0].gender === 'male' ? 'men' : 'women'
    const room = group.length > 1 ? fit(kind, group.length, helped(group)) : undefined
    if (room) place(group, room)
    else singles.push(...group)
  }
  for (const p of singles.sort((a, b) => Number(!!b.needs_assistance) - Number(!!a.needs_assistance))) {
    const room = fit(p.gender === 'male' ? 'men' : 'women', 1, !!p.needs_assistance)
    if (room) place([p], room)
  }
  return plan
}

/** Places everyone still without a room, or only the chosen bookings and only on one floor, as far as the rooms allow. Counts are people. */
export async function autoAssignRooms(db: Db, tripId: string, staffId: string, hotelId?: string, only: { bookingIds?: string[]; floor?: string } = {}): Promise<{ placed: number; left: number }> {
  const board = await roomingBoard(db, tripId, hotelId)
  const waiting = only.bookingIds?.length ? board.unplaced.filter((p) => only.bookingIds!.includes(p.booking_id)) : board.unplaced
  const rooms = only.floor ? board.rooms.filter((r) => floorOf(r.label) === only.floor) : board.rooms
  const plan = suggestRooms(waiting, rooms.map((r) => ({ id: r.id, kind: r.kind, capacity: r.capacity, used: r.people.length, label: r.label })))
  const byRoom = new Map<string, string[]>()
  for (const [pilgrim, room] of Object.entries(plan)) byRoom.set(room, [...(byRoom.get(room) ?? []), pilgrim])
  let placed = 0
  for (const [room, ids] of byRoom) if ((await assignRoom(db, ids, room, staffId)).ok) placed += ids.length
  return { placed, left: waiting.length - placed }
}

/** Seats every booking still without a bus on the first bus with room for all of it. Counts are people with a seat. */
export async function autoAssignBuses(db: Db, tripId: string, staffId: string): Promise<{ placed: number; left: number }> {
  const board = await roomingBoard(db, tripId)
  const free = new Map(board.buses.map((b) => [b.no, b.capacity - b.seats]))
  let placed = 0
  let left = 0
  for (const booking of board.unbussed) {
    const bus = board.buses.find((b) => free.get(b.no)! >= booking.seats)
    if (bus && (await assignBus(db, booking.booking_id, bus.no, staffId)).ok) { free.set(bus.no, free.get(bus.no)! - booking.seats); placed += booking.seats }
    else left += booking.seats
  }
  return { placed, left }
}

export { rankRooms, type RoomFit } from './roomRank'
