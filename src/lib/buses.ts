import type { Db, SqlStatement } from './db'
import { SEAT_HOLDING, getTrip } from './trips'

export interface BusInfoInput { plate: string; driver_name: string; driver_phone: string; supervisor_name: string; supervisor_phone: string; depart_time: string; seats?: number | null }
export type BusInfo = Omit<BusInfoInput, 'seats'> & { no: number; own_seats: number | null }
export interface BusRider {
  pilgrim_id: string; name_ar: string; gender: 'male' | 'female'; child: boolean; takes_seat: boolean; seat_no: number | null
  phone: string; booking_id: string; number: string; lead_name: string; is_lead: boolean; go: boolean; back: boolean
}
export interface BusView extends BusInfo {
  capacity: number; seats: number; riders: BusRider[]
  counts: { men: number; women: number; children: number }
}
export interface ManifestRow {
  pilgrim_id: string; seat_no: number | null; name_ar: string; name_en: string; nationality: string; gender: 'male' | 'female'
  birth_date: string; passport_no: string; passport_expiry: string; phone: string; number: string
}
type Fail<E extends string> = { ok: false; error: E }

const TRAVELLING = `b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`
const FIELDS: Exclude<keyof BusInfoInput, 'seats'>[] = ['plate', 'driver_name', 'driver_phone', 'supervisor_name', 'supervisor_phone', 'depart_time']
const BLANK: Omit<BusInfo, 'no'> = { plate: '', driver_name: '', driver_phone: '', supervisor_name: '', supervisor_phone: '', depart_time: '', own_seats: null }
const audit = (staffId: string, action: string, tripId: string, detail: unknown): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, 'trip', ?, ?)`,
  params: [crypto.randomUUID(), staffId, action, tripId, JSON.stringify(detail)],
})
/** Twelve or under on the day the trip leaves. */
const isChild = (birth: string, depart: string) => {
  const [by, bm, bd] = birth.split('-').map(Number)
  const [dy, dm, dd] = depart.split('-').map(Number)
  return dy - by - (dm < bm || (dm === bm && dd < bd) ? 1 : 0) < 12
}

export async function busesView(db: Db, tripId: string): Promise<BusView[]> {
  const trip = await getTrip(db, tripId)
  if (!trip) return []
  const [saved, riders] = await Promise.all([
    db.all<BusInfo>('SELECT no, plate, driver_name, driver_phone, supervisor_name, supervisor_phone, depart_time, seats AS own_seats FROM buses WHERE trip_id = ?', tripId),
    db.all<Omit<BusRider, 'child' | 'takes_seat' | 'is_lead' | 'go' | 'back'> & { bus_no: number; birth_date: string; takes_seat: number; is_lead: number; go: string | null; back: string | null }>(
      `SELECT p.id AS pilgrim_id, p.name_ar, p.gender, p.birth_date, p.takes_seat, p.seat_no, p.bus_no, p.is_lead,
              COALESCE(NULLIF(p.phone, ''), l.phone, '') AS phone, b.id AS booking_id, b.number, l.name_ar AS lead_name,
              (SELECT at FROM boarding WHERE pilgrim_id = p.id AND leg = 'go') AS go, (SELECT at FROM boarding WHERE pilgrim_id = p.id AND leg = 'back') AS back
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
       WHERE b.trip_id = ? AND ${TRAVELLING} AND p.bus_no IS NOT NULL
       ORDER BY p.seat_no IS NULL, p.seat_no, b.number, p.is_lead DESC, p.created_at, p.rowid`, tripId),
  ])
  const info = new Map(saved.map((s) => [s.no, s]))
  return Array.from({ length: trip.buses }, (_, i) => {
    const no = i + 1
    const list: BusRider[] = riders.filter((r) => r.bus_no === no).map((r) => ({
      pilgrim_id: r.pilgrim_id, name_ar: r.name_ar, gender: r.gender, child: isChild(r.birth_date, trip.depart_date), takes_seat: !!r.takes_seat,
      seat_no: r.seat_no, phone: r.phone, booking_id: r.booking_id, number: r.number, lead_name: r.lead_name, is_lead: !!r.is_lead, go: !!r.go, back: !!r.back,
    }))
    return {
      ...BLANK, ...info.get(no), no, capacity: info.get(no)?.own_seats ?? trip.seats_per_bus, riders: list,
      seats: list.filter((r) => r.takes_seat).length,
      counts: {
        men: list.filter((r) => !r.child && r.gender === 'male').length,
        women: list.filter((r) => !r.child && r.gender === 'female').length,
        children: list.filter((r) => r.child).length,
      },
    }
  })
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const phoneOk = (p: string) => { const d = p.replace(/[\s+\-()]/g, ''); return /^\d{8,15}$/.test(d) }

export async function saveBusInfo(db: Db, tripId: string, no: number, input: BusInfoInput, staffId: string): Promise<{ ok: true; timeChanged: boolean } | Fail<'not_found'> | { ok: false; error: 'invalid'; fields: (keyof BusInfoInput)[] }> {
  const trip = await getTrip(db, tripId)
  if (!trip || !Number.isInteger(no) || no < 1 || no > trip.buses) return { ok: false, error: 'not_found' }
  const v = Object.fromEntries(FIELDS.map((f) => [f, String(input[f] ?? '').trim().replace(/\s+/g, ' ')])) as unknown as Omit<BusInfoInput, 'seats'>
  const seats = input.seats ?? null
  const bad: (keyof BusInfoInput)[] = []
  if (v.plate.length > 15) bad.push('plate')
  if (v.driver_name.length > 60) bad.push('driver_name')
  if (v.driver_phone && !phoneOk(v.driver_phone)) bad.push('driver_phone')
  if (v.supervisor_name.length > 60) bad.push('supervisor_name')
  if (v.supervisor_phone && !phoneOk(v.supervisor_phone)) bad.push('supervisor_phone')
  if (v.depart_time && !TIME.test(v.depart_time)) bad.push('depart_time')
  if (seats !== null) {
    // A bus cannot get smaller than the riders on it or a seat number already given.
    const used = await db.first<{ riders: number; top: number | null }>(
      `SELECT COUNT(*) FILTER (WHERE p.takes_seat = 1) AS riders, MAX(p.seat_no) AS top FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
       WHERE b.trip_id = ? AND ${TRAVELLING} AND p.bus_no = ?`, tripId, no)
    if (!Number.isInteger(seats) || seats < 1 || seats > 80 || seats < Number(used?.riders ?? 0) || seats < Number(used?.top ?? 0)) bad.push('seats')
  }
  if (bad.length) return { ok: false, error: 'invalid', fields: bad }
  const before = await db.first<{ depart_time: string }>('SELECT depart_time FROM buses WHERE trip_id = ? AND no = ?', tripId, no)
  await db.batch([
    { sql: `INSERT INTO buses (trip_id, no, ${FIELDS.join(', ')}, seats, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (trip_id, no) DO UPDATE SET ${FIELDS.map((f) => `${f} = excluded.${f}`).join(', ')}, seats = excluded.seats, updated_at = excluded.updated_at`,
      params: [tripId, no, ...FIELDS.map((f) => v[f]), seats, new Date().toISOString()] },
    audit(staffId, 'bus.details', tripId, { bus: no, ...v, seats }),
  ])
  // A leaving time set or moved is news for the riders (see tripDay.notifyBusChange); the first save with no time is not.
  return { ok: true, timeChanged: !!v.depart_time && (before?.depart_time ?? '') !== v.depart_time && !!before }
}

export async function addBus(db: Db, tripId: string, staffId: string): Promise<{ ok: true; no: number } | Fail<'not_found' | 'full'>> {
  const trip = await getTrip(db, tripId)
  if (!trip) return { ok: false, error: 'not_found' }
  if (trip.buses >= 20) return { ok: false, error: 'full' }
  const no = trip.buses + 1
  await db.batch([
    { sql: 'DELETE FROM buses WHERE trip_id = ? AND no = ?', params: [tripId, no] },
    { sql: 'UPDATE trips SET buses = ? WHERE id = ?', params: [no, tripId] },
    audit(staffId, 'bus.added', tripId, { bus: no }),
  ])
  return { ok: true, no }
}

/** Removes the trip's last bus while nobody rides it; a trip keeps at least one. */
export async function removeLastBus(db: Db, tripId: string, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'occupied' | 'last'>> {
  const trip = await getTrip(db, tripId)
  if (!trip) return { ok: false, error: 'not_found' }
  if (trip.buses <= 1) return { ok: false, error: 'last' }
  const no = trip.buses
  const riders = `SELECT 1 FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE b.trip_id = ? AND ${TRAVELLING} AND p.bus_no = ?`
  const [removed] = await db.batch([
    { sql: `UPDATE trips SET buses = buses - 1 WHERE id = ? AND buses = ? AND NOT EXISTS (${riders})`, params: [tripId, no, tripId, no] },
    { sql: `DELETE FROM buses WHERE trip_id = ? AND no = ? AND (SELECT buses FROM trips WHERE id = ?) < ?`, params: [tripId, no, tripId, no] },
  ])
  if (!removed.changes) return { ok: false, error: 'occupied' }
  await db.batch([audit(staffId, 'bus.removed', tripId, { bus: no })])
  return { ok: true }
}

export async function setSeat(db: Db, pilgrimId: string, seat: number | null, staffId: string): Promise<{ ok: true } | Fail<'not_found' | 'no_bus' | 'taken' | 'invalid'>> {
  const p = await db.first<{ trip_id: string; bus_no: number | null; seats_per_bus: number }>(
    `SELECT b.trip_id, p.bus_no, COALESCE((SELECT seats FROM buses WHERE trip_id = b.trip_id AND no = p.bus_no), t.seats_per_bus) AS seats_per_bus
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id WHERE p.id = ? AND ${TRAVELLING}`, pilgrimId)
  if (!p) return { ok: false, error: 'not_found' }
  if (p.bus_no == null) return { ok: false, error: 'no_bus' }
  if (seat !== null && (!Number.isInteger(seat) || seat < 1 || seat > p.seats_per_bus)) return { ok: false, error: 'invalid' }
  // The seat is checked inside the update itself, so two staff cannot give the same seat at once.
  const [moved] = await db.batch([
    { sql: `UPDATE pilgrims SET seat_no = ? WHERE id = ? AND (? IS NULL OR NOT EXISTS (
              SELECT 1 FROM pilgrims o JOIN bookings ob ON ob.id = o.booking_id
              WHERE ob.trip_id = ? AND ob.status IN ${SEAT_HOLDING} AND ob.service != 'visa_only' AND o.bus_no = ? AND o.seat_no = ? AND o.id != ?))`,
      params: [seat, pilgrimId, seat, p.trip_id, p.bus_no, seat, pilgrimId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'pilgrim.seat', 'pilgrim', ?, ? WHERE EXISTS (SELECT 1 FROM pilgrims WHERE id = ? AND seat_no IS ?)`,
      params: [crypto.randomUUID(), staffId, pilgrimId, JSON.stringify({ bus: p.bus_no, seat }), pilgrimId, seat] },
  ])
  return moved.changes ? { ok: true } : { ok: false, error: 'taken' }
}

/** Numbers everyone on the bus who has a seat but no number yet, filling free seats in order so a family sits together. */
export async function autoSeats(db: Db, tripId: string, busNo: number, staffId: string): Promise<{ placed: number }> {
  const bus = (await busesView(db, tripId)).find((b) => b.no === busNo)
  if (!bus) return { placed: 0 }
  const taken = new Set(bus.riders.map((r) => r.seat_no).filter((s): s is number => s != null))
  const free = Array.from({ length: bus.capacity }, (_, i) => i + 1).filter((s) => !taken.has(s))
  const waiting = bus.riders.filter((r) => r.seat_no == null && r.takes_seat)
    .sort((a, b) => a.number.localeCompare(b.number) || Number(b.is_lead) - Number(a.is_lead))
  let placed = 0
  for (const r of waiting) {
    const seat = free.shift()
    if (seat == null) break
    if ((await setSeat(db, r.pilgrim_id, seat, staffId)).ok) placed++
  }
  return { placed }
}

/** What the border crossing asks of each rider of one bus, by seat. Staff only: it carries passport numbers. */
export function busManifest(db: Db, tripId: string, busNo: number): Promise<ManifestRow[]> {
  return db.all<ManifestRow>(
    `SELECT p.id AS pilgrim_id, p.seat_no, p.name_ar, p.name_en, p.nationality, p.gender, p.birth_date, p.passport_no, p.passport_expiry,
            COALESCE(NULLIF(p.phone, ''), l.phone, '') AS phone, b.number
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
     WHERE b.trip_id = ? AND ${TRAVELLING} AND p.bus_no = ?
     ORDER BY p.seat_no IS NULL, p.seat_no, b.number, p.is_lead DESC, p.created_at, p.rowid`, tripId, busNo)
}
