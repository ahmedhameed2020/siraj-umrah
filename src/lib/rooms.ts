import type { Db, SqlStatement } from './db'
import { SEAT_HOLDING, getTrip } from './trips'

export type RoomKind = 'men' | 'women' | 'family'
export const ROOM_KINDS: RoomKind[] = ['men', 'women', 'family']
export const ROOM_KIND_NAMES: Record<RoomKind, string> = { men: 'رجال', women: 'نساء', family: 'عائلة' }

export interface RoomInput { label: string; kind: RoomKind; capacity: number }
export interface BoardPerson { pilgrim_id: string; name_ar: string; gender: 'male' | 'female'; booking_id: string; number: string; lead_name: string; takes_seat: number; room_id: string | null; bus_no: number | null }
export interface BoardRoom { id: string; label: string; kind: RoomKind; capacity: number; people: BoardPerson[] }
export interface BoardBooking { booking_id: string; number: string; lead_name: string; people: number; seats: number }
export interface Board {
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

export async function addRoom(db: Db, tripId: string, input: RoomInput, staffId: string): Promise<{ ok: true; id: string } | Fail<'invalid' | 'label_taken' | 'not_found'>> {
  const label = input.label.trim()
  if (!label || label.length > 12 || !ROOM_KINDS.includes(input.kind) || !Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 10) return { ok: false, error: 'invalid' }
  if (!(await getTrip(db, tripId))) return { ok: false, error: 'not_found' }
  if (await db.first('SELECT 1 FROM rooms WHERE trip_id = ? AND label = ?', tripId, label)) return { ok: false, error: 'label_taken' }
  const id = crypto.randomUUID()
  await db.batch([
    { sql: 'INSERT INTO rooms (id, trip_id, label, kind, capacity) VALUES (?, ?, ?, ?, ?)', params: [id, tripId, label, input.kind, input.capacity] },
    audit(staffId, 'room.added', 'trip', tripId, { label, kind: input.kind, capacity: input.capacity }),
  ])
  return { ok: true, id }
}

export async function deleteRoom(db: Db, roomId: string, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'occupied'>> {
  const room = await db.first<{ trip_id: string; label: string }>('SELECT trip_id, label FROM rooms WHERE id = ?', roomId)
  if (!room) return { ok: false, error: 'not_found' }
  const occupied = `EXISTS (SELECT 1 FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.room_id = ? AND ${TRAVELLING})`
  const [, removed] = await db.batch([
    // People on cancelled or expired bookings no longer hold a bed; their old room is let go.
    { sql: `UPDATE pilgrims SET room_id = NULL WHERE room_id = ? AND NOT ${occupied}`, params: [roomId, roomId] },
    { sql: `DELETE FROM rooms WHERE id = ? AND NOT ${occupied}`, params: [roomId, roomId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'room.removed', 'trip', ?, ? WHERE NOT EXISTS (SELECT 1 FROM rooms WHERE id = ?)`,
      params: [crypto.randomUUID(), staffId, room.trip_id, JSON.stringify({ label: room.label }), roomId] },
  ])
  return removed.changes ? { ok: true } : { ok: false, error: 'occupied' }
}

/** Puts pilgrims in a room, or takes them out of theirs when `roomId` is null. All of them move, or none. */
export async function assignRoom(db: Db, pilgrimIds: string[], roomId: string | null, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'full' | 'gender' | 'invalid'>> {
  const ids = [...new Set(pilgrimIds)]
  if (ids.length === 0 || ids.length > 20) return { ok: false, error: 'invalid' }
  const people = await db.all<{ id: string; gender: 'male' | 'female'; trip_id: string }>(
    `SELECT p.id, p.gender, b.trip_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id IN (${marks(ids.length)}) AND ${TRAVELLING}`, ...ids)
  if (people.length !== ids.length) return { ok: false, error: 'not_found' }
  if (roomId === null) {
    await db.batch([
      { sql: `UPDATE pilgrims SET room_id = NULL WHERE id IN (${marks(ids.length)})`, params: ids },
      ...ids.map((id) => audit(staffId, 'pilgrim.room', 'pilgrim', id, { room: null })),
    ])
    return { ok: true }
  }
  const room = await db.first<{ id: string; trip_id: string; label: string; kind: RoomKind; capacity: number }>('SELECT * FROM rooms WHERE id = ?', roomId)
  if (!room || people.some((p) => p.trip_id !== room.trip_id)) return { ok: false, error: 'not_found' }
  if (room.kind !== 'family' && people.some((p) => (p.gender === 'male') !== (room.kind === 'men'))) return { ok: false, error: 'gender' }
  // The beds are counted inside the update itself, so two staff filling the last bed cannot both succeed.
  const [moved] = await db.batch([
    { sql: `UPDATE pilgrims SET room_id = ? WHERE id IN (${marks(ids.length)})
            AND (SELECT COUNT(*) FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.room_id = ? AND ${TRAVELLING} AND p.id NOT IN (${marks(ids.length)})) + ? <= ?`,
      params: [roomId, ...ids, roomId, ...ids, ids.length, room.capacity] },
    ...ids.map((id) => ({
      sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'pilgrim.room', 'pilgrim', ?, ? WHERE EXISTS (SELECT 1 FROM pilgrims WHERE id = ? AND room_id = ?)`,
      params: [crypto.randomUUID(), staffId, id, JSON.stringify({ room: room.label }), id, roomId],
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
      ? { sql: 'UPDATE pilgrims SET bus_no = NULL WHERE booking_id = ?', params: [bookingId] }
      : { sql: `UPDATE pilgrims SET bus_no = ? WHERE booking_id = ?
                AND (SELECT COUNT(*) FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
                     WHERE b.trip_id = ? AND ${TRAVELLING} AND p.bus_no = ? AND p.takes_seat = 1 AND p.booking_id != ?) + ? <= ?`,
          params: [busNo, bookingId, booking.trip_id, busNo, bookingId, booking.seats, booking.seats_per_bus] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'booking.bus', 'booking', ?, ?
            WHERE EXISTS (SELECT 1 FROM pilgrims WHERE booking_id = ? AND bus_no IS ?)`,
      params: [crypto.randomUUID(), staffId, bookingId, JSON.stringify({ bus: busNo }), bookingId, busNo] },
  ])
  return moved.changes > 0 ? { ok: true } : { ok: false, error: 'full' }
}

export async function roomingBoard(db: Db, tripId: string): Promise<Board> {
  const trip = await getTrip(db, tripId)
  const [rooms, people] = await Promise.all([
    db.all<Omit<BoardRoom, 'people'>>('SELECT id, label, kind, capacity FROM rooms WHERE trip_id = ? ORDER BY length(label), label', tripId),
    db.all<BoardPerson>(
      `SELECT p.id AS pilgrim_id, p.name_ar, p.gender, p.takes_seat, p.room_id, p.bus_no, b.id AS booking_id, b.number, l.name_ar AS lead_name
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
       WHERE b.trip_id = ? AND ${TRAVELLING} ORDER BY b.number, p.is_lead DESC, p.created_at, p.rowid`, tripId),
  ])
  const bookings = new Map<string, BoardBooking & { bus: number | null }>()
  for (const p of people) {
    const b = bookings.get(p.booking_id) ?? { booking_id: p.booking_id, number: p.number, lead_name: p.lead_name, people: 0, seats: 0, bus: p.bus_no }
    b.people++; b.seats += p.takes_seat; if (p.bus_no == null) b.bus = null
    bookings.set(p.booking_id, b)
  }
  const strip = ({ bus: _bus, ...b }: BoardBooking & { bus: number | null }): BoardBooking => b
  const all = [...bookings.values()]
  return {
    rooms: rooms.map((r) => ({ ...r, people: people.filter((p) => p.room_id === r.id) })),
    unplaced: people.filter((p) => !p.room_id),
    buses: Array.from({ length: trip?.buses ?? 0 }, (_, i) => {
      const on = all.filter((b) => b.bus === i + 1)
      return { no: i + 1, seats: on.reduce((n, b) => n + b.seats, 0), capacity: trip!.seats_per_bus, bookings: on.map(strip) }
    }),
    unbussed: all.filter((b) => b.bus === null).map(strip),
  }
}

interface Seeker { pilgrim_id: string; booking_id: string; gender: 'male' | 'female' }
interface Space { id: string; kind: RoomKind; capacity: number; used: number }

/**
 * Proposes a room for each person without breaking a rule: a mixed family stays whole in a family room,
 * people of one gender go to their own rooms (together when they booked together), and whoever does not fit is left out.
 */
export function suggestRooms(people: Seeker[], rooms: Space[]): Record<string, string> {
  const left = new Map(rooms.map((r) => [r.id, r.capacity - r.used]))
  const plan: Record<string, string> = {}
  // The tightest room that still fits, so large gaps stay free for large groups.
  const fit = (kind: RoomKind, size: number) =>
    rooms.filter((r) => r.kind === kind && left.get(r.id)! >= size).sort((a, b) => left.get(a.id)! - left.get(b.id)!)[0]
  const place = (group: Seeker[], room: Space) => { for (const p of group) plan[p.pilgrim_id] = room.id; left.set(room.id, left.get(room.id)! - group.length) }

  const groups = new Map<string, Seeker[]>()
  for (const p of people) groups.set(p.booking_id, [...(groups.get(p.booking_id) ?? []), p])
  const mixed = (g: Seeker[]) => g.some((p) => p.gender !== g[0].gender)
  const ordered = [...groups.values()].sort((a, b) => Number(mixed(b)) - Number(mixed(a)) || b.length - a.length)

  const singles: Seeker[] = []
  for (const group of ordered) {
    if (mixed(group)) {
      const room = fit('family', group.length)
      if (room) place(group, room)
      continue
    }
    const kind: RoomKind = group[0].gender === 'male' ? 'men' : 'women'
    const room = group.length > 1 ? fit(kind, group.length) : undefined
    if (room) place(group, room)
    else singles.push(...group)
  }
  for (const p of singles) {
    const room = fit(p.gender === 'male' ? 'men' : 'women', 1)
    if (room) place([p], room)
  }
  return plan
}

/** Places everyone still without a room, as far as the rooms allow. Counts are people. */
export async function autoAssignRooms(db: Db, tripId: string, staffId: string): Promise<{ placed: number; left: number }> {
  const board = await roomingBoard(db, tripId)
  const plan = suggestRooms(board.unplaced, board.rooms.map((r) => ({ id: r.id, kind: r.kind, capacity: r.capacity, used: r.people.length })))
  const byRoom = new Map<string, string[]>()
  for (const [pilgrim, room] of Object.entries(plan)) byRoom.set(room, [...(byRoom.get(room) ?? []), pilgrim])
  let placed = 0
  for (const [room, ids] of byRoom) if ((await assignRoom(db, ids, room, staffId)).ok) placed += ids.length
  return { placed, left: board.unplaced.length - placed }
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
