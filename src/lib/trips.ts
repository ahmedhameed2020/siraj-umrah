import type { Db } from './db'
import type { ChildBand, PriceTable, RoomPrice, Trip } from './rules'

export interface TripRow extends Trip {
  name: string
  return_date: string
  register_until: string
  hotel: string
  visits_madinah: number
  show_schedule: number
  status: 'draft' | 'open' | 'full' | 'closed'
  /** Hours an unpaid booking keeps its seat; null for no deadline. */
  hold_hours: number | null
  /** When pilgrims pay: after the visa, in full before it, or a deposit before and the rest after. */
  pay_timing: PayTiming
  /** Group discount: from this many seat-taking people… */
  group_min?: number | null
  /** …this many riyals off each of them. */
  group_off?: number | null
}
export type PayTiming = 'after' | 'before' | 'deposit'
export const PAY_TIMINGS: PayTiming[] = ['after', 'before', 'deposit']

/** Booking statuses that hold a seat. */
export const SEAT_HOLDING = `('pending', 'review', 'paid')`

/** All seats of trip `t` (an alias in the query): each bus at its own size, or the trip's usual one. */
export const SEAT_TOTAL = (t: string) =>
  `(${t}.buses * ${t}.seats_per_bus + COALESCE((SELECT SUM(x.seats - ${t}.seats_per_bus) FROM buses x WHERE x.trip_id = ${t}.id AND x.no <= ${t}.buses AND x.seats IS NOT NULL), 0))`
const WITH_SEATS = `SELECT t.*, ${SEAT_TOTAL('t')} AS seat_total FROM trips t`

export function getTrip(db: Db, tripId: string): Promise<TripRow | null> {
  return db.first<TripRow>(`${WITH_SEATS} WHERE t.id = ?`, tripId)
}

/** The trip the public site sells: the earliest open one. */
export function getOpenTrip(db: Db): Promise<TripRow | null> {
  return db.first<TripRow>(`${WITH_SEATS} WHERE t.status = 'open' ORDER BY t.depart_date LIMIT 1`)
}

/** Trips a visitor can still register for on `today` (YYYY-MM-DD, Qatar), nearest departure first. */
export function listOpenTrips(db: Db, today: string): Promise<TripRow[]> {
  return db.all<TripRow>(`${WITH_SEATS} WHERE t.status = 'open' AND t.register_until >= ? ORDER BY t.depart_date`, today)
}

/** The rooms a trip offers with their prices, and its child age bands. */
export async function getPriceTable(db: Db, tripId: string): Promise<PriceTable> {
  const [rooms, childBands] = await Promise.all([
    db.all<RoomPrice>('SELECT room_type, price_no_visa, price_with_visa FROM trip_prices WHERE trip_id = ? ORDER BY price_no_visa', tripId),
    db.all<ChildBand>('SELECT under_age, price_no_visa, price_with_visa, takes_seat FROM trip_child_bands WHERE trip_id = ? ORDER BY under_age', tripId),
  ])
  return { rooms, childBands }
}

export async function seatsTaken(db: Db, tripId: string): Promise<number> {
  const row = await db.first<{ taken: number }>(
    `SELECT COALESCE(SUM(seats), 0) AS taken FROM bookings
     WHERE trip_id = ? AND status IN ${SEAT_HOLDING}`,
    tripId,
  )
  return row!.taken
}

export async function getSettings(db: Db): Promise<Record<string, string>> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM settings')
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

/** Today's date in Qatar (UTC+3, no daylight saving) as YYYY-MM-DD. */
export function qatarDate(now: Date): string {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10)
}
