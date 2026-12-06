import type { BookingStatus } from './admin'
import type { Db } from './db'
import { requiredKinds } from './documents'
import type { Service } from './rules'
import { tripDocuments } from './pipeline'
import { toAsciiDigits } from './rules'

export interface BoardRow {
  id: string; number: string; status: BookingStatus; service: Service; people: number; created_at: string; hold_until: string | null
  amount: number | null; paid: number; remaining: number | null; pay_method: 'fawran' | 'cash'
  lead_name: string; lead_phone: string | null
  /** Documents uploaded against documents required, for everyone on the booking. */
  docs_have: number; docs_need: number; docs_review: boolean; docs_unclear: boolean
  /** Visas issued against visas the booking includes (0 when it has none). */
  visa_done: number; visa_need: number; visa_rejected: boolean
  /** Everyone with a seat has a bus. */
  on_bus: boolean
  /** Registered in the last two days and not opened by staff yet. */
  is_new: boolean
  /** Someone on it still lacks details (an imported list saved with gaps). */
  incomplete: boolean
  /** Paid nothing, part or all: what staff without the money view see instead of amounts. */
  pay_state: 'none' | 'part' | 'full'
  /** Another live booking on the trip has someone with the same Arabic name: maybe entered twice. */
  maybe_dup: boolean
  /** Lower-case text the list searches: names, numbers, phones, passports and IDs of everyone on the booking. */
  search: string
}
export type StatusCounts = Record<'all' | BookingStatus, number>

const LIVE: BookingStatus[] = ['pending', 'review', 'paid']

/** Every booking on a trip with what the registrants list shows and filters on, newest first, and how many there are in each status. */
export async function bookingBoard(db: Db, tripId: string, now: Date): Promise<{ rows: BoardRow[]; counts: StatusCounts }> {
  const [bookings, people, documents] = await Promise.all([
    db.all<Omit<BoardRow, 'remaining' | 'docs_have' | 'docs_need' | 'docs_review' | 'docs_unclear' | 'visa_done' | 'visa_need' | 'visa_rejected' | 'on_bus' | 'is_new' | 'incomplete' | 'maybe_dup' | 'pay_state' | 'search' | 'people'> & { people_count: number; seen_at: string | null; refunded: number }>(
      `SELECT b.id, b.number, b.status, b.service, b.people_count, b.created_at, b.seen_at, b.hold_until, b.amount, b.pay_method,
              (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid, (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS refunded,
              l.name_ar AS lead_name, l.phone AS lead_phone
       FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
       WHERE b.trip_id = ? ORDER BY b.created_at DESC, b.number DESC`, tripId),
    db.all<{ id: string; booking_id: string; name_ar: string; name_en: string; phone: string | null; passport_no: string; qid: string | null; resident: number; visa_status: string; bus_no: number | null; takes_seat: number; gaps: number }>(
      `SELECT p.id, p.booking_id, p.name_ar, p.name_en, p.phone, p.passport_no, p.qid, p.resident, p.visa_status, p.bus_no, p.takes_seat,
              (p.name_en = '' OR p.nationality = '' OR p.gender = '' OR p.birth_date = '' OR p.passport_no = '' OR p.passport_expiry = '') AS gaps
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE b.trip_id = ?`, tripId),
    tripDocuments(db, tripId),
  ])
  const byBooking = new Map<string, typeof people>()
  for (const p of people) byBooking.set(p.booking_id, [...(byBooking.get(p.booking_id) ?? []), p])
  const docsOf = new Map<string, typeof documents>()
  for (const d of documents) docsOf.set(d.pilgrim_id, [...(docsOf.get(d.pilgrim_id) ?? []), d])
  // Names folded so spacing, hamza and alef maqsura do not hide a repeat.
  const fold = (n: string) => n.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ًٌٍَُِّْـ]/g, '').replace(/\s+/g, ' ').trim()
  const liveIds = new Set(bookings.filter((b) => LIVE.includes(b.status)).map((b) => b.id))
  const owners = new Map<string, Set<string>>()
  for (const p of people) if (liveIds.has(p.booking_id)) { const k = fold(p.name_ar); owners.set(k, (owners.get(k) ?? new Set()).add(p.booking_id)) }
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000).toISOString()

  const rows: BoardRow[] = bookings.map(({ people_count, seen_at, ...b }) => {
    const members = byBooking.get(b.id) ?? []
    const live = LIVE.includes(b.status)
    let have = 0, need = 0, review = false, unclear = false
    if (live) for (const m of members) {
      const kinds = requiredKinds(!!m.resident)
      const mine = (docsOf.get(m.id) ?? []).filter((d) => kinds.includes(d.kind))
      need += kinds.length; have += mine.length
      review ||= mine.some((d) => d.status === 'uploaded'); unclear ||= mine.some((d) => d.status === 'unclear')
    }
    const withVisa = live && b.service !== 'trip'
    const search = [b.number, ...members.flatMap((m) => [m.name_ar, m.name_en, m.phone ?? '', m.passport_no, m.qid ?? ''])].join(' ')
    return {
      ...b, people: people_count, remaining: b.amount == null ? null : Math.max(0, b.amount - (b.paid - b.refunded)),
      docs_have: have, docs_need: need, docs_review: review, docs_unclear: unclear,
      visa_need: withVisa ? members.length : 0, visa_done: withVisa ? members.filter((m) => m.visa_status === 'issued').length : 0,
      visa_rejected: withVisa && members.some((m) => m.visa_status === 'rejected'),
      on_bus: b.service === 'visa_only' || members.filter((m) => m.takes_seat).every((m) => m.bus_no != null),
      is_new: !seen_at && b.created_at > twoDaysAgo,
      incomplete: members.some((m) => !!m.gaps),
      pay_state: b.status === 'paid' || (b.amount != null && b.amount > 0 && b.paid - b.refunded >= b.amount) ? 'full' : b.paid > 0 ? 'part' : 'none',
      maybe_dup: live && members.some((m) => (owners.get(fold(m.name_ar))?.size ?? 0) > 1),
      search: toAsciiDigits(search).toLowerCase().replace(/[\s+-]+/g, ' '),
    }
  })
  const counts: StatusCounts = { all: rows.length, pending: 0, review: 0, paid: 0, cancelled: 0, expired: 0 }
  for (const r of rows) counts[r.status]++
  return { rows, counts }
}
