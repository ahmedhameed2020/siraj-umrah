/**
 * The owner's numbers board: for each current trip, how full it is and where the money stands.
 * Money is the owner's only: callers check the role before showing this.
 */
import { tripStats } from './admin'
import type { Db } from './db'
import { SEAT_TOTAL } from './trips'

export interface TripNumbers {
  id: string; name: string; depart_date: string; return_date: string; status: string
  capacity: number; seatsTaken: number; bookings: number; people: number
  paidBookings: number; unpaidBookings: number; collected: number; due: number
}
export interface MoneyBoard { trips: TripNumbers[]; totals: Omit<TripNumbers, 'id' | 'name' | 'depart_date' | 'return_date' | 'status'> }

/** Trips that have not ended more than this many days ago stay on the board. */
const KEEP_DAYS = 45

export async function moneyBoard(db: Db, today: string): Promise<MoneyBoard> {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)
  const rows = await db.all<{ id: string; name: string; depart_date: string; return_date: string; status: string; capacity: number }>(
    `SELECT t.id, t.name, t.depart_date, t.return_date, t.status, ${SEAT_TOTAL('t')} AS capacity
     FROM trips t WHERE t.return_date >= ? AND t.status != 'draft' ORDER BY t.depart_date`, since)
  const trips = await Promise.all(rows.map(async (t) => {
    const s = await tripStats(db, t.id)
    return {
      ...t, seatsTaken: s.seats, bookings: s.bookings, people: s.people,
      paidBookings: s.paid, unpaidBookings: s.waiting, collected: s.collected, due: s.due,
    }
  }))
  const sum = (k: keyof MoneyBoard['totals']) => trips.reduce((n, t) => n + t[k], 0)
  const keys = ['capacity', 'seatsTaken', 'bookings', 'people', 'paidBookings', 'unpaidBookings', 'collected', 'due'] as const
  return { trips, totals: Object.fromEntries(keys.map((k) => [k, sum(k)])) as MoneyBoard['totals'] }
}
