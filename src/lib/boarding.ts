import type { Db } from './db'
import { SEAT_HOLDING } from './trips'
import { assignBus } from './rooms'

export type Leg = 'go' | 'back'
export const LEGS: Leg[] = ['go', 'back']
export const LEG_NAMES: Record<Leg, string> = { go: 'الذهاب', back: 'العودة' }

export interface BoardingRow { pilgrim_id: string; name_ar: string; booking_id: string; number: string; bus_no: number | null; boarded: number; at: string | null }
export type CheckIn =
  | { ok: true; pilgrim_id: string; name_ar: string; number: string; bus_no: number | null; placed: boolean; already: boolean; wrong_bus: boolean }
  | { ok: false; error: 'not_found' }

export const TRAVELLER = `b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`

/**
 * Marks a pilgrim as on the bus for this leg. A second scan changes nothing and says so;
 * someone assigned to a different bus than the one being loaded is still recorded, and flagged.
 */
export async function checkIn(db: Db, tripId: string, pilgrimId: string, leg: Leg, staffId: string, now: Date, loadingBus?: number | null): Promise<CheckIn> {
  if (!LEGS.includes(leg)) return { ok: false, error: 'not_found' }
  const p = await db.first<{ name_ar: string; number: string; bus_no: number | null; booking_id: string }>(
    `SELECT p.name_ar, b.number, p.bus_no, b.id AS booking_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ? AND b.trip_id = ? AND ${TRAVELLER}`, pilgrimId, tripId)
  if (!p) return { ok: false, error: 'not_found' }
  // Buses are sometimes settled at the door: someone with none who boards the bus being loaded goes on it, with their booking.
  let busNo = p.bus_no
  let placed = false
  if (busNo == null && loadingBus != null && (await assignBus(db, p.booking_id, loadingBus, staffId)).ok) { busNo = loadingBus; placed = true }
  const added = await db.run('INSERT INTO boarding (pilgrim_id, leg, at, staff_id) VALUES (?, ?, ?, ?) ON CONFLICT (pilgrim_id, leg) DO NOTHING', pilgrimId, leg, now.toISOString(), staffId)
  return { ok: true, pilgrim_id: pilgrimId, name_ar: p.name_ar, number: p.number, bus_no: busNo, placed, already: added.changes === 0, wrong_bus: loadingBus != null && busNo != null && busNo !== loadingBus }
}

export async function undoCheckIn(db: Db, pilgrimId: string, leg: Leg): Promise<void> {
  await db.run('DELETE FROM boarding WHERE pilgrim_id = ? AND leg = ?', pilgrimId, leg)
}

/** Everyone travelling on the trip (or on one bus) with whether they have boarded this leg. */
export function boardingList(db: Db, tripId: string, leg: Leg, busNo?: number | null): Promise<BoardingRow[]> {
  return db.all<BoardingRow>(
    `SELECT p.id AS pilgrim_id, p.name_ar, b.id AS booking_id, b.number, p.bus_no, x.at, CASE WHEN x.at IS NULL THEN 0 ELSE 1 END AS boarded
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id LEFT JOIN boarding x ON x.pilgrim_id = p.id AND x.leg = ?
     WHERE b.trip_id = ? AND ${TRAVELLER} AND (? IS NULL OR p.bus_no = ?)
     ORDER BY boarded, p.name_ar`, leg, tripId, busNo ?? null, busNo ?? null)
}
