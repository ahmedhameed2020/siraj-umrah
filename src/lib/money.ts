/**
 * One definition of a booking's money, used by every screen and paper:
 *   original    what the booking was worth before any adjustment
 *   adjustments owner-approved changes to its value (discounts, settlements)
 *   final       original + adjustments (bookings.amount)
 *   paid        confirmed payments
 *   refunded    money given back
 *   net         paid − refunded (what the campaign actually holds)
 *   balance     final − net (what is still owed)
 * A refund alone lowers net and so raises the balance; only an adjustment changes the value.
 */
import type { Db } from './db'

export const PAID_SQL = `(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed')`
export const REFUNDED_SQL = `(SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id)`
export const ADJUSTED_SQL = `(SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = b.id)`
export const NET_SQL = `(${PAID_SQL} - ${REFUNDED_SQL})`

export interface Money { original: number | null; adjustments: number; final: number | null; paid: number; refunded: number; net: number; balance: number | null }

export function money(final: number | null, adjustments: number, paid: number, refunded: number): Money {
  const net = paid - refunded
  return { original: final == null ? null : final - adjustments, adjustments, final, paid, refunded, net, balance: final == null ? null : Math.max(0, final - net) }
}

export async function bookingMoney(db: Db, bookingId: string): Promise<Money | null> {
  const r = await db.first<{ amount: number | null; adj: number; paid: number; refunded: number }>(
    `SELECT b.amount, ${ADJUSTED_SQL} AS adj, ${PAID_SQL} AS paid, ${REFUNDED_SQL} AS refunded FROM bookings b WHERE b.id = ?`, bookingId)
  return r ? money(r.amount, r.adj, r.paid, r.refunded) : null
}
