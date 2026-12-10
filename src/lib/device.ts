import type { Db } from './db'
import { SEAT_HOLDING, qatarDate } from './trips'

/** ADR-012: whether a booking's phone has the app installed and the trip reminders on. */
export interface DeviceStatus { app: boolean; push: boolean; seenAt: string | null }

const HOUR = 3_600_000
const DAY = 86_400_000
/** From this many days before departure the gate can no longer be put off. */
export const FIRM_DAYS = 3

const LIVE_TRAVELLER = `b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`

/** Record that the portal opened as an installed app. At most one write an hour per booking. */
export async function markAppSeen(db: Db, bookingId: string, now: Date): Promise<boolean> {
  const at = now.toISOString()
  const before = new Date(now.getTime() - HOUR).toISOString()
  const r = await db.run('UPDATE bookings SET app_seen_at = ? WHERE id = ? AND (app_seen_at IS NULL OR app_seen_at < ?)', at, bookingId, before)
  return r.changes > 0
}

/** App and reminder status for these bookings (missing ids read as nothing set up). */
export async function deviceStatus(db: Db, bookingIds: string[]): Promise<Map<string, DeviceStatus>> {
  const out = new Map<string, DeviceStatus>()
  const ids = [...new Set(bookingIds)]
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90)
    const marks = part.map(() => '?').join(',')
    const rows = await db.all<{ id: string; app_seen_at: string | null; subs: number }>(
      `SELECT b.id, b.app_seen_at, (SELECT COUNT(*) FROM push_subscriptions s WHERE s.booking_id = b.id) AS subs
       FROM bookings b WHERE b.id IN (${marks})`, ...part)
    for (const r of rows) out.set(r.id, { app: !!r.app_seen_at, push: r.subs > 0, seenAt: r.app_seen_at })
  }
  for (const id of ids) if (!out.has(id)) out.set(id, { app: false, push: false, seenAt: null })
  return out
}

/**
 * Whether this booking's pilgrim should be asked to set up the phone, and how firmly:
 * `soft` can be put off for a day, `firm` (from departure − FIRM_DAYS to the return day) cannot. Null: not asked.
 */
export async function setupDue(db: Db, bookingId: string, now: Date): Promise<'soft' | 'firm' | null> {
  const t = await db.first<{ depart_date: string; return_date: string }>(
    `SELECT t.depart_date, t.return_date FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ? AND ${LIVE_TRAVELLER}`, bookingId)
  if (!t) return null
  const today = qatarDate(now)
  if (today > t.return_date) return null
  const firmFrom = new Date(Date.parse(`${t.depart_date}T00:00:00Z`) - FIRM_DAYS * DAY).toISOString().slice(0, 10)
  return today >= firmFrom ? 'firm' : 'soft'
}
