import type { Db } from './db'
import type { Trip } from './rules'

export interface TripRow extends Trip {
  name: string
  return_date: string
  register_until: string
  hotel: string
  visits_madinah: number
  status: 'draft' | 'open' | 'full' | 'closed'
}

/** Booking statuses that hold a seat. */
export const SEAT_HOLDING = `('pending', 'review', 'paid')`

export function getTrip(db: Db, tripId: string): Promise<TripRow | null> {
  return db.first<TripRow>('SELECT * FROM trips WHERE id = ?', tripId)
}

/** The trip the public site sells: the earliest open one. */
export function getOpenTrip(db: Db): Promise<TripRow | null> {
  return db.first<TripRow>(`SELECT * FROM trips WHERE status = 'open' ORDER BY depart_date LIMIT 1`)
}

export async function seatsTaken(db: Db, tripId: string): Promise<number> {
  const row = await db.first<{ taken: number }>(
    `SELECT COALESCE(SUM(people_count), 0) AS taken FROM bookings
     WHERE trip_id = ? AND service != 'visa_only' AND status IN ${SEAT_HOLDING}`,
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
