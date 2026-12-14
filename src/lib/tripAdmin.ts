import type { Db, SqlStatement } from './db'
import { ROOM_TYPES, type RoomType } from './rules'
import { PAY_TIMINGS, SEAT_HOLDING, SEAT_TOTAL, getTrip, seatsTaken, type PayTiming, type TripRow } from './trips'

export interface TripInput {
  name: string; depart_date: string; return_date: string; register_until: string
  buses: number; seats_per_bus: number; hotel: string; visits_madinah: boolean
  /** One inclusive price per person, whatever room the office assigns. */
  price_no_visa: number; price_with_visa: number
  rooms: RoomType[]
  /** Hours an unpaid booking keeps its seat; null for no deadline. */
  hold_hours: number | null
  status: 'draft' | 'open' | 'closed'
  /** Left out, an edit keeps the trip's current choice and a new trip pays after the visa. */
  pay_timing?: PayTiming
}

export type TripField = keyof TripInput
export type SaveTripResult =
  | { ok: true; id: string }
  | { ok: false; error: 'invalid'; fields: Partial<Record<TripField, string>> }
  | { ok: false; error: 'date_taken' | 'capacity' | 'not_found' }

export interface ChildBandInput { label: string; under_age: number; price_no_visa: number; price_with_visa: number; takes_seat: boolean }
export interface ChildBandRow { id: string; label: string; under_age: number; price_no_visa: number; price_with_visa: number; takes_seat: number }
export type BandResult = { ok: true } | { ok: false; error: 'invalid' | 'not_found' }

export interface TripListRow extends TripRow { seats_taken: number; capacity: number }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (s: string) => DATE.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
export const MAX_PRICE = 100_000

export function tripErrors(t: TripInput): Partial<Record<TripField, string>> {
  const e: Partial<Record<TripField, string>> = {}
  if (!t.name.trim()) e.name = 'اكتب اسم الرحلة'
  if (!t.hotel.trim()) e.hotel = 'اكتب اسم الفندق'
  if (!isDate(t.depart_date)) e.depart_date = 'اختر تاريخ السفر'
  if (!isDate(t.return_date) || t.return_date < t.depart_date) e.return_date = 'تاريخ العودة يكون بعد السفر'
  if (!isDate(t.register_until) || t.register_until > t.depart_date) e.register_until = 'آخر موعد للتسجيل يكون قبل السفر'
  if (!whole(t.buses, 1, 20)) e.buses = 'عدد الباصات من 1 إلى 20'
  if (!whole(t.seats_per_bus, 1, 80)) e.seats_per_bus = 'عدد المقاعد من 1 إلى 80'
  if (!whole(t.price_no_visa, 1, MAX_PRICE)) e.price_no_visa = 'اكتب السعر بالريال'
  if (!whole(t.price_with_visa, 1, MAX_PRICE)) e.price_with_visa = 'اكتب السعر بالريال'
  // The visa only adds to the price: a lower «with visa» price is two numbers typed the wrong way round.
  else if (whole(t.price_no_visa, 1, MAX_PRICE) && t.price_with_visa < t.price_no_visa) e.price_with_visa = 'السعر مع التأشيرة لا يقل عن السعر بدونها'
  if (t.rooms.length === 0 || t.rooms.some((r) => !ROOM_TYPES.includes(r))) e.rooms = 'اختر نوع تسكين واحدًا على الأقل'
  if (t.hold_hours !== null && !whole(t.hold_hours, 1, 720)) e.hold_hours = 'المهلة من ساعة إلى 30 يومًا'
  if (!['draft', 'open', 'closed'].includes(t.status)) e.status = 'اختر الحالة'
  if (t.pay_timing !== undefined && !PAY_TIMINGS.includes(t.pay_timing)) e.pay_timing = 'اختر موعد الدفع'
  return e
}

/** Creates a trip, or rewrites trip `id`. Its price applies to bookings made from now on. */
export async function saveTrip(db: Db, input: TripInput, staffId: string, id?: string): Promise<SaveTripResult> {
  const t = { ...input, name: input.name.trim(), hotel: input.hotel.trim(), rooms: [...new Set(input.rooms)] }
  const fields = tripErrors(t)
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields }

  const before = id ? await getTrip(db, id) : null
  if (id && !before) return { ok: false, error: 'not_found' }
  const tripId = id ?? `trip-${t.depart_date}`
  if (await db.first('SELECT 1 FROM trips WHERE depart_date = ? AND id != ?', t.depart_date, tripId)) return { ok: false, error: 'date_taken' }
  if (!id && (await getTrip(db, tripId))) return { ok: false, error: 'date_taken' }
  // Buses keep their own size when they have one; the rest take the trip's usual number.
  const own = id ? await db.all<{ seats: number }>('SELECT seats FROM buses WHERE trip_id = ? AND no <= ? AND seats IS NOT NULL', id, t.buses) : []
  const total = t.buses * t.seats_per_bus + own.reduce((n, b) => n + b.seats - t.seats_per_bus, 0)
  if (id && (await seatsTaken(db, id)) > total) return { ok: false, error: 'capacity' }

  const values = [t.name, t.depart_date, t.return_date, t.register_until, t.buses, t.seats_per_bus, t.hotel, t.price_no_visa, t.price_with_visa, t.visits_madinah ? 1 : 0, t.hold_hours, t.status, t.pay_timing ?? before?.pay_timing ?? 'after']
  const statements: SqlStatement[] = [
    id
      ? { sql: `UPDATE trips SET name = ?, depart_date = ?, return_date = ?, register_until = ?, buses = ?, seats_per_bus = ?, hotel = ?, price_no_visa = ?, price_with_visa = ?, visits_madinah = ?, hold_hours = ?, status = ?, pay_timing = ? WHERE id = ?`, params: [...values, tripId] }
      : { sql: `INSERT INTO trips (name, depart_date, return_date, register_until, buses, seats_per_bus, hotel, price_no_visa, price_with_visa, visits_madinah, hold_hours, status, pay_timing, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, params: [...values, tripId] },
    // The hotel typed on the trip is its Makkah hotel, as long as it has just one; with several, they are managed from rooming.
    { sql: `INSERT INTO hotels (id, trip_id, city, name) SELECT ?, ?, 'makkah', ? WHERE NOT EXISTS (SELECT 1 FROM hotels WHERE trip_id = ? AND city = 'makkah')`,
      params: [crypto.randomUUID(), tripId, t.hotel, tripId] },
    { sql: `UPDATE hotels SET name = ? WHERE trip_id = ? AND city = 'makkah' AND (SELECT COUNT(*) FROM hotels WHERE trip_id = ? AND city = 'makkah') = 1`,
      params: [t.hotel, tripId, tripId] },
    { sql: 'DELETE FROM trip_prices WHERE trip_id = ?', params: [tripId] },
    ...t.rooms.map((room) => ({ sql: 'INSERT INTO trip_prices (trip_id, room_type, price_no_visa, price_with_visa) VALUES (?, ?, ?, ?)', params: [tripId, room, t.price_no_visa, t.price_with_visa] })),
    audit(staffId, id ? 'trip.updated' : 'trip.created', tripId, id ? changes(before!, t) : { name: t.name, depart_date: t.depart_date }),
  ]
  await db.batch(statements)
  return { ok: true, id: tripId }
}

const audit = (staffId: string, action: string, tripId: string, detail: unknown): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, 'trip', ?, ?)`,
  params: [crypto.randomUUID(), staffId, action, tripId, JSON.stringify(detail)],
})

function changes(before: TripRow, after: TripInput): Record<string, unknown> {
  const now: Record<string, unknown> = { ...after, visits_madinah: after.visits_madinah ? 1 : 0 }
  delete now.rooms
  const was = before as unknown as Record<string, unknown>
  return Object.fromEntries(Object.keys(now).filter((k) => was[k] !== now[k]).map((k) => [k, { from: was[k], to: now[k] }]))
}

export function listChildBands(db: Db, tripId: string): Promise<ChildBandRow[]> {
  return db.all<ChildBandRow>('SELECT id, label, under_age, price_no_visa, price_with_visa, takes_seat FROM trip_child_bands WHERE trip_id = ? ORDER BY under_age', tripId)
}

/** Adds an age band, or changes the one already set for that age. */
export async function saveChildBand(db: Db, tripId: string, input: ChildBandInput, staffId: string): Promise<BandResult> {
  const label = input.label.trim()
  if (!label || !whole(input.under_age, 1, 17) || !whole(input.price_no_visa, 0, MAX_PRICE) || !whole(input.price_with_visa, 0, MAX_PRICE)) return { ok: false, error: 'invalid' }
  const trip = await getTrip(db, tripId)
  if (!trip) return { ok: false, error: 'not_found' }
  // A child's price is a discount on the adult's, never above it.
  if (input.price_no_visa > trip.price_no_visa || input.price_with_visa > trip.price_with_visa) return { ok: false, error: 'invalid' }
  await db.batch([
    { sql: `INSERT INTO trip_child_bands (id, trip_id, label, under_age, price_no_visa, price_with_visa, takes_seat) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (trip_id, under_age) DO UPDATE SET label = excluded.label, price_no_visa = excluded.price_no_visa, price_with_visa = excluded.price_with_visa, takes_seat = excluded.takes_seat`,
      params: [crypto.randomUUID(), tripId, label, input.under_age, input.price_no_visa, input.price_with_visa, input.takes_seat ? 1 : 0] },
    audit(staffId, 'trip.child_band', tripId, { ...input, label }),
  ])
  return { ok: true }
}

export async function deleteChildBand(db: Db, tripId: string, bandId: string, staffId: string): Promise<BandResult> {
  const band = await db.first<ChildBandRow>('SELECT id, label, under_age FROM trip_child_bands WHERE id = ? AND trip_id = ?', bandId, tripId)
  if (!band) return { ok: false, error: 'not_found' }
  await db.batch([
    { sql: 'DELETE FROM trip_child_bands WHERE id = ? AND trip_id = ?', params: [bandId, tripId] },
    audit(staffId, 'trip.child_band_removed', tripId, { label: band.label, under_age: band.under_age }),
  ])
  return { ok: true }
}

export type TripState = 'draft' | 'closed' | 'ended' | 'registration_over' | 'full' | 'open'
export const TRIP_STATE_TEXT: Record<TripState, string> = {
  draft: 'مسودة · لا تظهر في الموقع', closed: 'مغلقة', ended: 'انتهت', registration_over: 'انتهى التسجيل', full: 'مكتملة', open: 'مفتوحة للتسجيل',
}
/** What a trip is today, the same on the trips list and on the trip's own page. */
export function tripState(t: Pick<TripRow, 'status' | 'return_date' | 'register_until'>, today: string, seats?: { taken: number; total: number }): TripState {
  if (t.status === 'draft') return 'draft'
  if (t.status === 'closed') return 'closed'
  if (t.return_date < today) return 'ended'
  if (t.register_until < today) return 'registration_over'
  if (t.status === 'full' || (seats && seats.total > 0 && seats.taken >= seats.total)) return 'full'
  return 'open'
}

/** Every trip, newest departure first, with how full it is. */
export function listTrips(db: Db): Promise<TripListRow[]> {
  return db.all<TripListRow>(
    `SELECT t.*, ${SEAT_TOTAL('t')} AS capacity, ${SEAT_TOTAL('t')} AS seat_total,
            (SELECT COALESCE(SUM(seats), 0) FROM bookings WHERE trip_id = t.id AND status IN ${SEAT_HOLDING}) AS seats_taken
     FROM trips t ORDER BY t.depart_date DESC`)
}

/** The trip a staff screen shows: the one asked for, else the nearest open one still ahead, else the latest. */
export async function pickTrip(db: Db, today: string, tripId?: string | null): Promise<TripRow | null> {
  if (tripId) {
    const asked = await getTrip(db, tripId)
    if (asked) return asked
  }
  return (
    (await db.first<TripRow>(`SELECT t.*, ${SEAT_TOTAL('t')} AS seat_total FROM trips t WHERE t.status = 'open' AND t.return_date >= ? ORDER BY t.depart_date LIMIT 1`, today)) ??
    (await db.first<TripRow>(`SELECT t.*, ${SEAT_TOTAL('t')} AS seat_total FROM trips t ORDER BY t.depart_date DESC LIMIT 1`))
  )
}

