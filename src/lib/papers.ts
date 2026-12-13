/**
 * The papers a pilgrim keeps: the booking confirmation, the account statement, refund receipts and the
 * receipt for original documents the office holds. Payment receipts live in receipts.ts.
 */
import { receipt, type Receipt } from './receipts'
import type { Db } from './db'
import { ADJUSTED_SQL, money } from './money'

export type RefundMethod = 'cash' | 'transfer'
export type OriginalKind = 'passport' | 'qid' | 'photo' | 'other'
export const ORIGINAL_NAMES: Record<OriginalKind, string> = { passport: 'جواز السفر', qid: 'البطاقة الشخصية', photo: 'صور شخصية', other: 'مستند آخر' }

const PAID = `(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed')`
const REFUNDED = `(SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id)`

export interface PaperBooking {
  id: string; number: string; service: string; status: string; people_count: number; seats: number; room_type: string | null
  created_at: string; hold_until: string | null; pay_method: string; lead_name: string; lead_phone: string | null
}
export interface PaperTrip { id: string; name: string; depart_date: string; return_date: string; hotel: string }

async function head(db: Db, bookingId: string) {
  return db.first<PaperBooking & { amount: number | null; paid: number; refunded: number; adjusted: number; t_id: string; t_name: string; depart_date: string; return_date: string; hotel: string }>(
    `SELECT b.id, b.number, b.service, b.status, b.people_count, b.seats, b.room_type, b.created_at, b.hold_until, b.pay_method, b.amount,
            l.name_ar AS lead_name, l.phone AS lead_phone, ${PAID} AS paid, ${REFUNDED} AS refunded, ${ADJUSTED_SQL} AS adjusted,
            t.id AS t_id, t.name AS t_name, t.depart_date, t.return_date, t.hotel
     FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`, bookingId)
}
const split = (h: NonNullable<Awaited<ReturnType<typeof head>>>) => ({
  booking: { id: h.id, number: h.number, service: h.service, status: h.status, people_count: h.people_count, seats: h.seats, room_type: h.room_type,
    created_at: h.created_at, hold_until: h.hold_until, pay_method: h.pay_method, lead_name: h.lead_name, lead_phone: h.lead_phone },
  trip: { id: h.t_id, name: h.t_name, depart_date: h.depart_date, return_date: h.return_date, hotel: h.hotel },
})

export interface Confirmation {
  booking: PaperBooking; trip: PaperTrip
  people: { name_ar: string; name_en: string; relation: string | null; is_lead: number; passport_no: string; nationality: string; price: number | null; takes_seat: number }[]
  /** Value before adjustments; total is the final value. net = paid − refunded; remaining = total − net. */
  original: number | null; total: number | null; paid: number; refunded: number; net: number; remaining: number | null
}
const figures = (h: { amount: number | null; adjusted: number; paid: number; refunded: number }) => {
  const m = money(h.amount, h.adjusted, h.paid, h.refunded)
  return { original: m.original, total: m.final, paid: m.paid, refunded: m.refunded, net: m.net, remaining: m.balance }
}

export async function confirmation(db: Db, bookingId: string): Promise<Confirmation | null> {
  const h = await head(db, bookingId)
  if (!h) return null
  const people = await db.all<Confirmation['people'][number]>(
    `SELECT name_ar, name_en, relation, is_lead, passport_no, nationality, price, takes_seat FROM pilgrims WHERE booking_id = ? ORDER BY is_lead DESC, created_at, rowid`, bookingId)
  return { ...split(h), people, ...figures(h) }
}

export interface StatementEntry { kind: 'payment' | 'refund'; id: string; number: string; at: string; amount: number; method: string; note: string | null }
export interface Adjustment { id: string; at: string; amount: number; kind: 'price' | 'settlement' | 'group' | 'coupon' | 'referral'; reason: string }
export interface Statement extends Omit<Confirmation, 'people'> { entries: StatementEntry[]; adjustments: Adjustment[] }

export async function statement(db: Db, bookingId: string): Promise<Statement | null> {
  const h = await head(db, bookingId)
  if (!h) return null
  const payments = await db.all<Omit<StatementEntry, 'kind' | 'number'>>(
    `SELECT id, decided_at AS at, amount, method, note FROM payments WHERE booking_id = ? AND status = 'confirmed' ORDER BY decided_at, rowid`, bookingId)
  const refunds = await db.all<Omit<StatementEntry, 'kind' | 'number'>>(
    'SELECT id, created_at AS at, amount, method, note FROM refunds WHERE booking_id = ? ORDER BY created_at, rowid', bookingId)
  const entries: StatementEntry[] = [
    ...payments.map((p, i) => ({ ...p, kind: 'payment' as const, number: `${h.number}-${i + 1}` })),
    ...refunds.map((r, i) => ({ ...r, kind: 'refund' as const, number: `${h.number}-R${i + 1}` })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const adjustments = await db.all<Adjustment>('SELECT id, created_at AS at, amount, kind, reason FROM booking_adjustments WHERE booking_id = ? ORDER BY created_at, rowid', bookingId)
  return { ...split(h), entries, adjustments, ...figures(h) }
}

/** Money given back. Never more than was paid and not yet refunded; logged like a payment. */
export async function recordRefund(
  db: Db, bookingId: string, input: { amount: number; method: RefundMethod; note?: string; settle?: { reason: string } }, staffId: string, now: Date,
): Promise<{ ok: true; id: string } | { ok: false; error: 'not_found' | 'invalid' | 'too_much' }> {
  const b = await db.first<{ amount: number | null; status: string; paid: number; refunded: number }>(`SELECT b.amount, b.status, ${PAID} AS paid, ${REFUNDED} AS refunded FROM bookings b WHERE b.id = ?`, bookingId)
  if (!b) return { ok: false, error: 'not_found' }
  if (!Number.isInteger(input.amount) || input.amount <= 0 || (input.method !== 'cash' && input.method !== 'transfer')) return { ok: false, error: 'invalid' }
  const reason = input.settle ? input.settle.reason.trim().slice(0, 200) : ''
  // A settlement lowers the booking value by the same amount; it needs a reason and a value to lower.
  if (input.settle && (!reason || b.amount == null || b.amount < input.amount)) return { ok: false, error: 'invalid' }
  if (input.amount > b.paid - b.refunded) return { ok: false, error: 'too_much' }
  const id = crypto.randomUUID()
  const note = input.note?.trim().slice(0, 200) || null
  const at = now.toISOString()
  await db.batch([
    { sql: 'INSERT INTO refunds (id, booking_id, amount, method, note, staff_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [id, bookingId, input.amount, input.method, note, staffId, at] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.refund', 'booking', ?, ?)`,
      params: [crypto.randomUUID(), staffId, bookingId, JSON.stringify({ amount: input.amount, method: input.method, note: note ?? undefined, settle: reason || undefined })] },
    ...(input.settle ? [
      { sql: `INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, refund_id, staff_id, created_at) VALUES (?, ?, ?, 'settlement', ?, ?, ?, ?)`,
        params: [crypto.randomUUID(), bookingId, -input.amount, reason, id, staffId, at] },
      { sql: 'UPDATE bookings SET amount = amount - ? WHERE id = ?', params: [input.amount, bookingId] },
    ] : [
      // A refund alone leaves money owed again: a booking marked paid goes back to waiting for payment (with no hold).
      { sql: `UPDATE bookings SET status = 'pending', hold_until = NULL WHERE id = ? AND status = 'paid'`, params: [bookingId] },
    ]),
  ])
  return { ok: true, id }
}

export interface RefundReceipt {
  id: string; number: string; amount: number; method: RefundMethod; note: string | null; at: string; staff_name: string | null
  booking_id: string; booking_number: string; lead_name: string; trip_name: string; depart_date: string; return_date: string
  paid: number; refunded_so_far: number
}

export async function refundReceipt(db: Db, refundId: string): Promise<RefundReceipt | null> {
  const r = await db.first<Omit<RefundReceipt, 'number'> & { seq: number }>(
    `SELECT r.id, r.amount, r.method, r.note, r.created_at AS at, s.name AS staff_name, b.id AS booking_id, b.number AS booking_number,
            l.name_ar AS lead_name, t.name AS trip_name, t.depart_date, t.return_date, ${PAID} AS paid,
            (SELECT COUNT(*) FROM refunds q WHERE q.booking_id = r.booking_id AND (q.created_at < r.created_at OR (q.created_at = r.created_at AND q.rowid <= r.rowid))) AS seq,
            (SELECT SUM(q.amount) FROM refunds q WHERE q.booking_id = r.booking_id AND (q.created_at < r.created_at OR (q.created_at = r.created_at AND q.rowid <= r.rowid))) AS refunded_so_far
     FROM refunds r JOIN bookings b ON b.id = r.booking_id JOIN trips t ON t.id = b.trip_id
     JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 LEFT JOIN staff s ON s.id = r.staff_id WHERE r.id = ?`, refundId)
  if (!r) return null
  const { seq, ...rest } = r
  return { ...rest, number: `${r.booking_number}-R${seq}` }
}

/** Notes the original papers the office takes from people on this booking; returns the new ids. */
export async function receiveOriginals(
  db: Db, bookingId: string, items: { pilgrimId: string; kind: OriginalKind; detail?: string }[], staffId: string, now: Date,
): Promise<string[]> {
  const mine = new Set((await db.all<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ?', bookingId)).map((p) => p.id))
  const ok = items.filter((i) => mine.has(i.pilgrimId) && i.kind in ORIGINAL_NAMES)
  if (!ok.length) return []
  const ids = ok.map(() => crypto.randomUUID())
  await db.batch([
    ...ok.map((i, n) => ({ sql: 'INSERT INTO originals (id, pilgrim_id, kind, detail, received_at, received_by) VALUES (?, ?, ?, ?, ?, ?)',
      params: [ids[n], i.pilgrimId, i.kind, i.detail?.trim().slice(0, 120) || null, now.toISOString(), staffId] })),
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.originals_in', 'booking', ?, ?)`,
      params: [crypto.randomUUID(), staffId, bookingId, JSON.stringify({ count: ok.length })] },
  ])
  return ids
}

export async function returnOriginal(db: Db, bookingId: string, originalId: string, staffId: string, now: Date): Promise<boolean> {
  const r = await db.run(
    `UPDATE originals SET returned_at = ?, returned_by = ? WHERE id = ? AND returned_at IS NULL
       AND pilgrim_id IN (SELECT id FROM pilgrims WHERE booking_id = ?)`, now.toISOString(), staffId, originalId, bookingId)
  if (!r.changes) return false
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.originals_out', 'booking', ?, '{}')`, crypto.randomUUID(), staffId, bookingId)
  return true
}

export interface OriginalItem { id: string; pilgrim_id: string; name_ar: string; kind: OriginalKind; detail: string | null; received_at: string; received_by: string | null; returned_at: string | null; returned_by: string | null }

export async function originalsReceipt(db: Db, bookingId: string): Promise<{ booking: PaperBooking; trip: PaperTrip; items: OriginalItem[]; held: number } | null> {
  const h = await head(db, bookingId)
  if (!h) return null
  const items = await db.all<OriginalItem>(
    `SELECT o.id, o.pilgrim_id, p.name_ar, o.kind, o.detail, o.received_at, a.name AS received_by, o.returned_at, z.name AS returned_by
     FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id LEFT JOIN staff a ON a.id = o.received_by LEFT JOIN staff z ON z.id = o.returned_by
     WHERE p.booking_id = ? ORDER BY p.is_lead DESC, p.created_at, p.rowid, o.received_at, o.rowid`, bookingId)
  return { ...split(h), items, held: items.filter((i) => !i.returned_at).length }
}

/** What anyone scanning a paper's QR may see: enough to tell it is genuine, never the pilgrim's details. */
export interface Verified { title: string; number: string; date: string; name: string; state: 'valid' | 'cancelled'; amount?: number; trip?: string; held?: number }

/** «محمد أحمد عبد الله» → «محمد أ. ع. ع.»: the first name, then initials. */
export function maskName(name: string): string {
  // «عبد الله» and «أبو بكر» are one name, so they get one initial.
  const parts = name.trim().split(/\s+/).reduce<string[]>((acc, w) => {
    const last = acc[acc.length - 1]
    if (last && /^(عبد|أبو|ابو)$/.test(last)) acc[acc.length - 1] = `${last} ${w}`; else acc.push(w)
    return acc
  }, [])
  const [first, ...rest] = parts
  return [first, ...rest.map((w) => `${w[0]}.`)].join(' ')
}

export async function verifyPaper(db: Db, kind: string, id: string): Promise<Verified | null> {
  if (kind === 'r') {
    const { receipt } = await import('./receipts')
    const r = await receipt(db, id)
    if (!r) return null
    const status = (await db.first<{ status: string }>('SELECT status FROM bookings WHERE id = ?', r.booking_id))?.status
    return { title: 'سند قبض', number: r.number, date: r.decided_at, name: maskName(r.lead_name), amount: r.amount, trip: r.trip_name, state: status === 'cancelled' ? 'cancelled' : 'valid' }
  }
  if (kind === 'f') {
    const r = await refundReceipt(db, id)
    if (!r) return null
    return { title: 'سند صرف', number: r.number, date: r.at, name: maskName(r.lead_name), amount: r.amount, trip: r.trip_name, state: 'valid' }
  }
  if (kind === 'k') {
    const row = await db.first<{ booking_id: string }>('SELECT booking_id FROM pilgrims WHERE id = ?', id)
    const { contract } = await import('./contracts')
    const k = row ? await contract(db, row.booking_id, id) : null
    if (!k) return null
    return { title: 'عقد خدمات العمرة', number: k.number, date: k.booking.created_at, name: maskName(k.pilgrim.name_ar), trip: k.trip.name,
      state: k.booking.status === 'cancelled' || k.booking.status === 'expired' ? 'cancelled' : 'valid' }
  }
  if (kind !== 'c' && kind !== 's' && kind !== 'o') return null
  const h = await head(db, id)
  if (!h) return null
  const base = { number: h.number, date: h.created_at, name: maskName(h.lead_name), trip: h.t_name }
  const gone = h.status === 'cancelled' || h.status === 'expired' ? 'cancelled' as const : 'valid' as const
  if (kind === 'c') return { ...base, title: 'تأكيد حجز', state: gone }
  if (kind === 's') return { ...base, title: 'كشف حساب', state: 'valid' }
  const held = (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ? AND o.returned_at IS NULL', id))?.n ?? 0
  return { ...base, title: 'إيصال استلام مستندات', state: 'valid', held }
}

/** Every voucher on a booking, in the order they were written: the payments as receipts, the refunds as payment vouchers. */
export async function voucherBook(db: Db, bookingId: string): Promise<{ receipts: Receipt[]; refunds: RefundReceipt[]; number: string } | null> {
  const s = await statement(db, bookingId)
  if (!s) return null
  const [receipts, refunds] = await Promise.all([
    Promise.all(s.entries.filter((e) => e.kind === 'payment').map((e) => receipt(db, e.id))),
    Promise.all(s.entries.filter((e) => e.kind === 'refund').map((e) => refundReceipt(db, e.id))),
  ])
  return { receipts: receipts.filter((r): r is Receipt => !!r), refunds: refunds.filter((r): r is RefundReceipt => !!r), number: s.booking.number }
}
