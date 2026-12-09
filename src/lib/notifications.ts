import type { Db, SqlStatement } from './db'
import { SEAT_HOLDING } from './trips'

export type NotificationKind = 'booking.created' | 'document.uploaded' | 'booking.expired'
  | 'booking.cancelled' | 'document.reuploaded' | 'payment.recorded' | 'referral.booked' | 'quote.submitted'
export const NOTIFICATION_KINDS: NotificationKind[] = ['booking.created', 'document.uploaded', 'booking.expired',
  'booking.cancelled', 'document.reuploaded', 'payment.recorded', 'referral.booked', 'quote.submitted']
export interface NotificationRow { id: string; kind: NotificationKind; booking_id: string; number: string; text: string; created_at: string }

/**
 * A statement that records a notification, only if its booking exists (so a refused booking leaves none).
 * An optional extra condition (SQL and its parameters) keeps the notice out when the change it announces did not happen.
 */
export function notifyStatement(kind: NotificationKind, bookingId: string, text: string, guard?: { sql: string; params: unknown[] }): SqlStatement {
  return {
    sql: `INSERT INTO notifications (id, kind, booking_id, text) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?)${guard ? ` AND ${guard.sql}` : ''}`,
    params: [crypto.randomUUID(), kind, bookingId, text, bookingId, ...(guard?.params ?? [])],
  }
}

export function listNotifications(db: Db, limit = 50): Promise<NotificationRow[]> {
  return db.all<NotificationRow>(
    `SELECT n.id, n.kind, n.booking_id, b.number, n.text, n.created_at FROM notifications n JOIN bookings b ON b.id = n.booking_id
     ORDER BY n.created_at DESC, n.rowid DESC LIMIT ?`, limit)
}

export async function unreadNotifications(db: Db, staffId: string): Promise<number> {
  const row = await db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM notifications
     WHERE created_at > COALESCE((SELECT notifications_seen_at FROM staff WHERE id = ?), '')`, staffId)
  return row!.n
}

export async function markNotificationsSeen(db: Db, staffId: string, now: Date): Promise<void> {
  await db.run('UPDATE staff SET notifications_seen_at = ? WHERE id = ?', now.toISOString(), staffId)
}

export interface TripAlerts {
  /** Unpaid bookings whose payment deadline has passed or falls within the next day. */
  expiring: { id: string; number: string; lead_name: string; hold_until: string }[]
  /** Pilgrims whose passport runs out less than six months after departure. */
  passports: { booking_id: string; number: string; name_ar: string; passport_expiry: string }[]
}

const SOON_HOURS = 24

export async function tripAlerts(db: Db, tripId: string, now: Date): Promise<TripAlerts> {
  const horizon = new Date(now.getTime() + SOON_HOURS * 3600_000).toISOString()
  const [expiring, passports] = await Promise.all([
    db.all<TripAlerts['expiring'][number]>(
      `SELECT b.id, b.number, l.name_ar AS lead_name, b.hold_until FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
       WHERE b.trip_id = ? AND b.status = 'pending' AND b.hold_until IS NOT NULL AND b.hold_until <= ?
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.id AND p.status = 'confirmed')
       ORDER BY b.hold_until`, tripId, horizon),
    db.all<TripAlerts['passports'][number]>(
      `SELECT b.id AS booking_id, b.number, p.name_ar, p.passport_expiry FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
       WHERE b.trip_id = ? AND b.status IN ${SEAT_HOLDING} AND p.passport_warning = 1 ORDER BY p.passport_expiry`, tripId),
  ])
  return { expiring, passports }
}
