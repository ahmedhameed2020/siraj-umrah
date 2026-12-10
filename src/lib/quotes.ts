import type { Db } from './db'
import { notifyStatement } from './notifications'
import { qatarDate } from './trips'

/*
 * Pilgrims' own words (batch 3). A pilgrim back from the trip leaves a rating and a few lines. They can be shown
 * on the site and in ads only when all three hold: the pilgrim consented, the rating is 4 or 5, and the admin
 * published them. Words are never edited; only the first name is ever shown. Withdrawing consent takes them down at once.
 */

export const MAX_QUOTE = 280
export const MIN_PUBLISH_RATING = 4

export interface Quote {
  id: string; booking_id: string; trip_id: string; first_name: string; rating: number; text: string
  consent: number; status: 'new' | 'published' | 'hidden'; published_at: string | null; created_at: string; updated_at: string
}

/** Shown publicly: consented, rated well, published. Every public read goes through this. */
const PUBLIC = `q.status = 'published' AND q.consent = 1 AND q.rating >= ${MIN_PUBLISH_RATING}`

/** A pilgrim may leave words once the trip is over, on a booking that went ahead. */
export async function canLeaveQuote(db: Db, bookingId: string, now: Date): Promise<boolean> {
  const b = await db.first<{ status: string; return_date: string | null }>(
    `SELECT b.status, t.return_date FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`, bookingId)
  return !!b && b.status === 'paid' && !!b.return_date && qatarDate(now) >= b.return_date
}

export const cleanQuote = (text: string) => (text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()

export type SaveResult = { ok: true } | { ok: false; error: 'not_allowed' | 'rating' | 'text' }

/**
 * Saves the pilgrim's words. Changing the words or the rating sends them back for review; ticking consent off
 * takes them down. The first name comes from the booking, never from the form.
 */
export async function saveQuote(db: Db, bookingId: string, input: { rating: number; text: string; consent: boolean }, now: Date): Promise<SaveResult> {
  if (!(await canLeaveQuote(db, bookingId, now))) return { ok: false, error: 'not_allowed' }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) return { ok: false, error: 'rating' }
  const text = cleanQuote(input.text)
  if (!text || [...text].length > MAX_QUOTE) return { ok: false, error: 'text' }
  const lead = await db.first<{ name_ar: string; trip_id: string }>(
    `SELECT p.name_ar, b.trip_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.booking_id = ? AND p.is_lead = 1`, bookingId)
  if (!lead) return { ok: false, error: 'not_allowed' }
  const firstName = lead.name_ar.trim().split(/\s+/)[0]
  const at = now.toISOString()
  // Staff hear of the first one only; edits go back to review quietly.
  const notice = notifyStatement('quote.submitted', bookingId, `انطباع جديد · ${lead.name_ar} · ★${input.rating}`,
    { sql: 'NOT EXISTS (SELECT 1 FROM pilgrim_quotes WHERE booking_id = ?)', params: [bookingId] })
  await db.batch([notice, { sql:
    `INSERT INTO pilgrim_quotes (id, booking_id, trip_id, first_name, rating, text, consent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (booking_id) DO UPDATE SET
       status = CASE WHEN excluded.text != pilgrim_quotes.text OR excluded.rating != pilgrim_quotes.rating THEN 'new' ELSE pilgrim_quotes.status END,
       published_at = CASE WHEN excluded.text != pilgrim_quotes.text OR excluded.rating != pilgrim_quotes.rating THEN NULL ELSE pilgrim_quotes.published_at END,
       rating = excluded.rating, text = excluded.text, consent = excluded.consent, updated_at = excluded.updated_at`,
    params: [crypto.randomUUID(), bookingId, lead.trip_id, firstName, input.rating, text, input.consent ? 1 : 0, at, at] }])
  return { ok: true }
}

/** The pilgrim takes back consent: the words leave the site and the ads at once, and stay with the office. */
export async function withdrawConsent(db: Db, bookingId: string, now: Date): Promise<boolean> {
  const r = await db.run(`UPDATE pilgrim_quotes SET consent = 0, updated_at = ? WHERE booking_id = ?`, now.toISOString(), bookingId)
  return r.changes > 0
}

export function quoteOf(db: Db, bookingId: string) {
  return db.first<Quote>(`SELECT * FROM pilgrim_quotes WHERE booking_id = ?`, bookingId)
}

// ---------- Office ----------

export type QuoteRow = Quote & { trip_name: string; depart_date: string; number: string }

export function listQuotes(db: Db) {
  return db.all<QuoteRow>(
    `SELECT q.*, t.name AS trip_name, t.depart_date, b.number FROM pilgrim_quotes q
       JOIN trips t ON t.id = q.trip_id JOIN bookings b ON b.id = q.booking_id
      ORDER BY CASE q.status WHEN 'new' THEN 0 WHEN 'published' THEN 1 ELSE 2 END, q.updated_at DESC LIMIT 500`)
}

export type ModerateResult = { ok: true } | { ok: false; error: 'not_found' | 'no_consent' | 'low_rating' }

/** The admin publishes or hides. Publishing needs the pilgrim's consent and a good rating; hiding always works. */
export async function moderateQuote(db: Db, id: string, publish: boolean, staffId: string, now: Date): Promise<ModerateResult> {
  const q = await db.first<Quote>(`SELECT * FROM pilgrim_quotes WHERE id = ?`, id)
  if (!q) return { ok: false, error: 'not_found' }
  if (publish && !q.consent) return { ok: false, error: 'no_consent' }
  if (publish && q.rating < MIN_PUBLISH_RATING) return { ok: false, error: 'low_rating' }
  await db.batch([
    { sql: `UPDATE pilgrim_quotes SET status = ?, published_at = ?, published_by = ? WHERE id = ?`,
      params: [publish ? 'published' : 'hidden', publish ? now.toISOString() : null, publish ? staffId : null, id] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, 'quote', ?, '{}')`,
      params: [crypto.randomUUID(), staffId, publish ? 'quote.published' : 'quote.hidden', id] },
  ])
  return { ok: true }
}

// ---------- Public ----------

/** `month` is the Arabic month name (ad studio); pilgrim pages format `depart_date` in their own language. */
export interface PublicQuote { id: string; first_name: string; rating: number; text: string; month: string; depart_date: string }

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

/** Newest published words, for the home page and the ad studio. */
export async function publicQuotes(db: Db, limit = 3): Promise<PublicQuote[]> {
  const rows = await db.all<{ id: string; first_name: string; rating: number; text: string; depart_date: string }>(
    `SELECT q.id, q.first_name, q.rating, q.text, t.depart_date FROM pilgrim_quotes q JOIN trips t ON t.id = q.trip_id
      WHERE ${PUBLIC} ORDER BY q.published_at DESC LIMIT ?`, limit)
  return rows.map((r) => ({ id: r.id, first_name: r.first_name, rating: r.rating, text: r.text, month: MONTHS[Number(r.depart_date.slice(5, 7)) - 1], depart_date: r.depart_date }))
}
