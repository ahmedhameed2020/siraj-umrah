import type { Db, SqlStatement } from './db'
import { phoneKey } from './portal'
import { SEAT_HOLDING } from './trips'
import { cleanPhone } from './validation'

/*
 * Customers (CRM, phase 1). One row per phone number the campaign knows: imported from «واصل» or a spreadsheet,
 * or picked up from bookings. Each number's status comes from its bookings every time it is shown, so it never
 * goes stale and nobody labels by hand. No amounts anywhere here: booking staff use these pages too.
 */

export type Segment = 'asked' | 'past' | 'upcoming' | 'new'
export const SEGMENTS: Segment[] = ['asked', 'past', 'upcoming', 'new']
export const SEGMENT_NAMES: Record<Segment | 'all', string> = {
  all: 'الكل', asked: 'سأل وما حجز', past: 'عميل سابق', upcoming: 'معتمر قادم', new: 'جديد',
}
export const SEGMENT_HINTS: Record<Segment, string> = {
  asked: 'بيننا محادثة أو حجز لم يكتمل، ولا حجز قائم الآن',
  past: 'سافر معنا في رحلة انتهت',
  upcoming: 'له حجز قائم في رحلة لم تعد بعد',
  new: 'رقم بلا محادثة ولا حجز',
}
export const isSegment = (s: string | undefined): s is Segment => SEGMENTS.includes(s as Segment)

export const DEFAULT_DAILY_CAP = 50
export const MAX_IMPORT_ROWS = 5000
export const IMPORT_CHUNK = 250

export interface ContactRow {
  id: string; phone: string; phone_key: string; name: string | null; name_manual: number; label: string | null
  note: string | null; last_message_at: string | null; source: 'import' | 'booking' | 'manual'; do_not_contact: number
  created_at: string; updated_at: string
}

export interface Customer extends ContactRow { segment: Segment; trips: number; nextTrip: string | null; lastTrip: string | null }

/** «+974 5512 3456», «0097455123456», «55123456» → «+97455123456». Too short to dial → null. */
export function contactPhone(raw: string | null | undefined): string | null {
  const phone = cleanPhone(String(raw ?? '').trim())
  if (!phone) return null
  return phone.replace(/\D/g, '').length >= 8 ? phone : null
}

/** A date from a spreadsheet cell, as an ISO timestamp, or null when it does not read as a date. */
export function cellDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  const s = String(value ?? '').trim()
  if (!s) return null
  // 2026-12-01, 2026/12/01 [10:30]
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/)
  if (m) return iso(+m[1], +m[2], +m[3], +(m[4] ?? 12), +(m[5] ?? 0))
  // 01/12/2026 — day first, as the Gulf writes it
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?/)
  if (m) return iso(+m[3], +m[2], +m[1], +(m[4] ?? 12), +(m[5] ?? 0))
  return null
}
function iso(y: number, mo: number, d: number, h: number, mi: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null
  return new Date(Date.UTC(y, mo - 1, d, h - 3, mi)).toISOString() // Qatar time → UTC
}

export interface ImportRow { phone: string; name?: string; label?: string; note?: string; last_message?: string }
export interface ImportReport { added: number; updated: number; unchanged: number; rejected: Array<{ row: number; phone: string }>; linked: number }

const clip = (s: string | undefined, n: number) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t ? t.slice(0, n) : null }

/**
 * Merges rows into the customers. A new number is added; a known one takes the file's name (unless staff typed
 * one), label and a later last-message date; staff's own note is never touched (a note from the file is kept only
 * where there is none). With `dryRun` nothing is written: the counts are what a real run would do.
 * `startRow` numbers the rows of this chunk for the report.
 */
export async function importContacts(db: Db, rows: ImportRow[], staffId: string, opts: { dryRun?: boolean; startRow?: number; fileName?: string } = {}): Promise<ImportReport> {
  const report: ImportReport = { added: 0, updated: 0, unchanged: 0, rejected: [], linked: 0 }
  const seen = new Map<string, { phone: string; name: string | null; label: string | null; note: string | null; last: string | null }>()
  rows.slice(0, MAX_IMPORT_ROWS).forEach((r, i) => {
    const phone = contactPhone(r.phone)
    if (!phone) { report.rejected.push({ row: (opts.startRow ?? 1) + i, phone: String(r.phone ?? '').slice(0, 30) }); return }
    const key = phoneKey(phone)
    const next = { phone, name: clip(r.name, 80), label: clip(r.label, 60), note: clip(r.note, 500), last: cellDate(r.last_message) }
    const before = seen.get(key)
    // The same number twice in one file: keep what each row adds.
    seen.set(key, before ? {
      phone, name: next.name ?? before.name, label: next.label ?? before.label, note: before.note ?? next.note,
      last: [before.last, next.last].filter(Boolean).sort().pop() ?? null,
    } : next)
  })
  if (!seen.size) return report

  const keys = [...seen.keys()]
  const existing = new Map<string, ContactRow>()
  for (let i = 0; i < keys.length; i += 90) {
    const part = keys.slice(i, i + 90)
    const found = await db.all<ContactRow>(`SELECT * FROM contacts WHERE phone_key IN (${part.map(() => '?').join(',')})`, ...part)
    found.forEach((c) => existing.set(c.phone_key, c))
  }
  const booked = new Set((await bookingPhones(db)).map((b) => b.key))

  const now = new Date().toISOString()
  const writes: SqlStatement[] = []
  for (const [key, r] of seen) {
    if (booked.has(key)) report.linked++
    const c = existing.get(key)
    if (!c) {
      report.added++
      writes.push({
        sql: `INSERT INTO contacts (id, phone, phone_key, name, label, note, last_message_at, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'import')`,
        params: [crypto.randomUUID(), r.phone, key, r.name, r.label, r.note, r.last],
      })
      continue
    }
    const name = c.name_manual || !r.name ? c.name : r.name
    const label = r.label ?? c.label
    const note = c.note ?? r.note
    const last = [c.last_message_at, r.last].filter(Boolean).sort().pop() ?? null
    if (name === c.name && label === c.label && note === c.note && last === c.last_message_at) { report.unchanged++; continue }
    report.updated++
    writes.push({ sql: `UPDATE contacts SET name = ?, label = ?, note = ?, last_message_at = ?, updated_at = ? WHERE id = ?`, params: [name, label, note, last, now, c.id] })
  }
  if (opts.dryRun) return report
  if (writes.length) {
    writes.push({
      sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'contacts.imported', 'contacts', '', ?)`,
      params: [crypto.randomUUID(), staffId, JSON.stringify({ file: opts.fileName?.slice(0, 80) ?? null, added: report.added, updated: report.updated, rejected: report.rejected.length })],
    })
    for (let i = 0; i < writes.length; i += 100) await db.batch(writes.slice(i, i + 100))
  }
  return report
}

interface BookingPhone { key: string; phone: string; name: string; status: string; depart: string; ret: string; booking_id: string; number: string; trip: string; service: string; people: number }

/** Every phone on a booking (any pilgrim on it), with what the customer status needs. */
function bookingPhones(db: Db): Promise<BookingPhone[]> {
  return db.all<Omit<BookingPhone, 'key'> & { key?: string }>(
    `SELECT p.phone, p.name_ar AS name, b.status, t.depart_date AS depart, t.return_date AS ret, b.id AS booking_id, b.number,
            t.name AS trip, b.service, b.people_count AS people
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id
      WHERE p.phone IS NOT NULL AND p.phone != ''
      ORDER BY p.is_lead DESC, t.depart_date DESC`,
  ).then((rows) => rows.map((r) => ({ ...r, key: phoneKey(r.phone) })).filter((r) => r.key))
}

const HOLDING = SEAT_HOLDING.replace(/[()' ]/g, '').split(',')

function segmentOf(own: BookingPhone[], lastMessage: string | null, today: string): { segment: Segment; trips: number; nextTrip: string | null; lastTrip: string | null } {
  const bookings = [...new Map(own.map((b) => [b.booking_id, b])).values()]
  const upcoming = bookings.filter((b) => HOLDING.includes(b.status) && b.ret >= today).sort((a, b) => a.depart.localeCompare(b.depart))
  const past = bookings.filter((b) => b.status === 'paid' && b.ret < today).sort((a, b) => b.depart.localeCompare(a.depart))
  const segment: Segment = upcoming.length ? 'upcoming' : past.length ? 'past' : (lastMessage || bookings.length) ? 'asked' : 'new'
  return { segment, trips: past.length, nextTrip: upcoming[0]?.depart ?? null, lastTrip: past[0]?.depart ?? null }
}

/**
 * Adds the phones of bookings that are not customers yet (a pilgrim who booked online, say). Cheap and
 * idempotent: run before the customers are shown.
 */
export async function syncBookingContacts(db: Db): Promise<number> {
  const phones = await bookingPhones(db)
  if (!phones.length) return 0
  const known = new Set((await db.all<{ phone_key: string }>('SELECT phone_key FROM contacts')).map((c) => c.phone_key))
  const fresh = new Map<string, BookingPhone>()
  for (const p of phones) if (!known.has(p.key) && !fresh.has(p.key)) fresh.set(p.key, p)
  const writes = [...fresh.values()].map((p) => ({
    sql: `INSERT OR IGNORE INTO contacts (id, phone, phone_key, name, source) VALUES (?, ?, ?, ?, 'booking')`,
    params: [crypto.randomUUID(), contactPhone(p.phone) ?? p.phone, p.key, p.name],
  }))
  for (let i = 0; i < writes.length; i += 100) await db.batch(writes.slice(i, i + 100))
  return writes.length
}

/** All customers with their status, newest contact first. Small enough (a few thousand) to work out in one go. */
export async function listCustomers(db: Db, today: string): Promise<Customer[]> {
  await syncBookingContacts(db)
  const [contacts, phones] = await Promise.all([db.all<ContactRow>('SELECT * FROM contacts'), bookingPhones(db)])
  const byKey = new Map<string, BookingPhone[]>()
  for (const p of phones) byKey.set(p.key, [...(byKey.get(p.key) ?? []), p])
  return contacts.map((c) => ({ ...c, ...segmentOf(byKey.get(c.phone_key) ?? [], c.last_message_at, today) }))
}

export type Sort = 'recent' | 'name'

/** Filter and order for the list page. */
export function pickCustomers(all: Customer[], o: { segment?: Segment | 'all'; q?: string; sort?: Sort; includeBlocked?: boolean }): Customer[] {
  const q = (o.q ?? '').trim().toLowerCase()
  const digits = q.replace(/\D/g, '')
  return all
    .filter((c) => !o.segment || o.segment === 'all' || c.segment === o.segment)
    .filter((c) => o.includeBlocked !== false || !c.do_not_contact)
    .filter((c) => !q || (c.name ?? '').toLowerCase().includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)))
    .sort(o.sort === 'name'
      ? (a, b) => (a.name ?? '￿').localeCompare(b.name ?? '￿', 'ar')
      : (a, b) => activity(b).localeCompare(activity(a)))
}
/** When we last heard from or travelled with them; when the file was imported only if there is nothing else. */
const activity = (c: Customer) => [c.last_message_at, c.nextTrip, c.lastTrip].filter(Boolean).sort().pop() ?? `0${c.created_at}`

export function countSegments(all: Customer[]): Record<Segment | 'all', number> {
  const counts = { all: 0, asked: 0, past: 0, upcoming: 0, new: 0 }
  for (const c of all) { counts.all++; counts[c.segment]++ }
  return counts
}

export interface CustomerBooking { booking_id: string; number: string; trip: string; depart: string; service: string; people: number; status: string }

export async function getCustomer(db: Db, id: string, today: string) {
  const c = await db.first<ContactRow>('SELECT * FROM contacts WHERE id = ?', id)
  if (!c) return null
  const own = (await bookingPhones(db)).filter((b) => b.key === c.phone_key)
  const bookings: CustomerBooking[] = [...new Map(own.map((b) => [b.booking_id, b])).values()]
    .map(({ booking_id, number, trip, depart, service, people, status }) => ({ booking_id, number, trip, depart, service, people, status }))
  const sends = await db.all<{ name: string; kind: string; sent_at: string }>(
    `SELECT k.name, s.kind, s.sent_at FROM contact_sends s JOIN campaigns k ON k.id = s.campaign_id WHERE s.contact_id = ? ORDER BY s.sent_at DESC LIMIT 20`, id)
  return { ...c, ...segmentOf(own, c.last_message_at, today), bookings, sends }
}

/** Staff correct the name, write a note, or mark the number «لا تراسلني». */
export async function updateCustomer(db: Db, id: string, input: { name: string; note: string; doNotContact: boolean }, staffId: string): Promise<{ ok: boolean }> {
  const c = await db.first<ContactRow>('SELECT * FROM contacts WHERE id = ?', id)
  if (!c) return { ok: false }
  const name = clip(input.name, 80)
  const note = clip(input.note, 500)
  const dnc = input.doNotContact ? 1 : 0
  if (name === c.name && note === c.note && dnc === c.do_not_contact) return { ok: true }
  await db.batch([
    { sql: `UPDATE contacts SET name = ?, name_manual = ?, note = ?, do_not_contact = ?, updated_at = ? WHERE id = ?`,
      params: [name, name !== c.name ? 1 : c.name_manual, note, dnc, new Date().toISOString(), id] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'contact.updated', 'contact', ?, ?)`,
      params: [crypto.randomUUID(), staffId, id, JSON.stringify({ do_not_contact: dnc !== c.do_not_contact ? dnc : undefined })] },
  ])
  return { ok: true }
}

/** Adds one number by hand (someone who called the office). Returns the existing customer when the number is known. */
export async function addCustomer(db: Db, input: { phone: string; name: string; note?: string }, staffId: string): Promise<{ ok: true; id: string } | { ok: false; error: 'phone' }> {
  const phone = contactPhone(input.phone)
  if (!phone) return { ok: false, error: 'phone' }
  const key = phoneKey(phone)
  const known = await db.first<{ id: string }>('SELECT id FROM contacts WHERE phone_key = ?', key)
  if (known) return { ok: true, id: known.id }
  const id = crypto.randomUUID()
  await db.batch([
    { sql: `INSERT INTO contacts (id, phone, phone_key, name, name_manual, note, source) VALUES (?, ?, ?, ?, 1, ?, 'manual')`, params: [id, phone, key, clip(input.name, 80), clip(input.note, 500)] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'contact.added', 'contact', ?, '{}')`, params: [crypto.randomUUID(), staffId, id] },
  ])
  return { ok: true, id }
}

// ---------- Sending a trip ad to a list ----------

export interface Campaign { id: string; name: string; segment: Segment | 'all'; message: string; trip_id: string | null; closed: number; created_at: string }

export async function createCampaign(db: Db, input: { name: string; segment: string; message: string; tripId?: string; couponId?: string }, staffId: string): Promise<{ ok: true; id: string } | { ok: false; error: 'name' | 'message' | 'segment' }> {
  const name = clip(input.name, 80)
  const message = (input.message ?? '').trim().slice(0, 1200)
  if (!name) return { ok: false, error: 'name' }
  if (!message) return { ok: false, error: 'message' }
  if (input.segment !== 'all' && !isSegment(input.segment)) return { ok: false, error: 'segment' }
  const id = crypto.randomUUID()
  await db.batch([
    { sql: `INSERT INTO campaigns (id, name, segment, message, trip_id, created_by) VALUES (?, ?, ?, ?, ?, ?)`, params: [id, name, input.segment, message, input.tripId || null, staffId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'campaign.created', 'campaign', ?, ?)`, params: [crypto.randomUUID(), staffId, id, JSON.stringify({ segment: input.segment })] },
    // The ad's coupon remembers the ad, so its bookings show which ad brought them.
    ...(input.couponId ? [{ sql: `UPDATE coupons SET campaign_id = ? WHERE id = ? AND campaign_id IS NULL`, params: [id, input.couponId] }] : []),
  ])
  return { ok: true, id }
}

export function listCampaigns(db: Db) {
  return db.all<Campaign & { sent: number; skipped: number }>(
    `SELECT k.*, COALESCE(SUM(s.kind = 'sent'), 0) AS sent, COALESCE(SUM(s.kind = 'skipped'), 0) AS skipped
       FROM campaigns k LEFT JOIN contact_sends s ON s.campaign_id = k.id GROUP BY k.id ORDER BY k.created_at DESC`)
}

export async function dailyCap(db: Db): Promise<number> {
  const v = Number((await db.first<{ value: string }>(`SELECT value FROM settings WHERE key = 'crm_daily_cap'`))?.value)
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEFAULT_DAILY_CAP
}

export async function setDailyCap(db: Db, cap: number): Promise<boolean> {
  if (!Number.isInteger(cap) || cap < 1 || cap > 500) return false
  await db.run(`INSERT INTO settings (key, value) VALUES ('crm_daily_cap', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, String(cap))
  return true
}

export async function sentToday(db: Db, today: string): Promise<number> {
  return (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM contact_sends WHERE sent_on = ? AND kind = 'sent'`, today))?.n ?? 0
}

/** Where a campaign stands: who is next, how many are left, and how many more may go today. */
export async function campaignQueue(db: Db, campaignId: string, today: string) {
  const campaign = await db.first<Campaign>('SELECT * FROM campaigns WHERE id = ?', campaignId)
  if (!campaign) return null
  const [all, done, cap, today_] = await Promise.all([
    listCustomers(db, today),
    db.all<{ contact_id: string; kind: string }>('SELECT contact_id, kind FROM contact_sends WHERE campaign_id = ?', campaignId),
    dailyCap(db), sentToday(db, today),
  ])
  const handled = new Set(done.map((d) => d.contact_id))
  const audience = pickCustomers(all, { segment: campaign.segment, includeBlocked: false })
  const waiting = audience.filter((c) => !handled.has(c.id))
  return {
    campaign, next: waiting[0] ?? null, left: waiting.length, total: audience.length + done.filter((d) => !audience.some((a) => a.id === d.contact_id)).length,
    sent: done.filter((d) => d.kind === 'sent').length, skipped: done.filter((d) => d.kind === 'skipped').length,
    cap, todayLeft: Math.max(0, cap - today_),
  }
}

/**
 * Records that the ad went to (or was skipped for) one customer. Refuses past the daily limit, for numbers marked
 * «لا تراسلني», and for a customer already handled in this campaign.
 */
export async function recordSend(db: Db, campaignId: string, contactId: string, kind: 'sent' | 'skipped', staffId: string, today: string): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'blocked' | 'cap' | 'done' }> {
  const [campaign, contact] = await Promise.all([
    db.first<{ closed: number }>('SELECT closed FROM campaigns WHERE id = ?', campaignId),
    db.first<{ do_not_contact: number }>('SELECT do_not_contact FROM contacts WHERE id = ?', contactId),
  ])
  if (!campaign || !contact) return { ok: false, error: 'not_found' }
  if (kind === 'sent' && contact.do_not_contact) return { ok: false, error: 'blocked' }
  if (kind === 'sent' && (await sentToday(db, today)) >= (await dailyCap(db))) return { ok: false, error: 'cap' }
  const r = await db.run(`INSERT OR IGNORE INTO contact_sends (campaign_id, contact_id, kind, staff_id, sent_on) VALUES (?, ?, ?, ?, ?)`, campaignId, contactId, kind, staffId, today)
  return r.changes === 1 ? { ok: true } : { ok: false, error: 'done' }
}

/** The campaign text for one customer: {الاسم} becomes their name, or drops out cleanly when there is none. */
export function personalise(message: string, name: string | null): string {
  const first = (name ?? '').trim().split(/\s+/).slice(0, 2).join(' ')
  return first ? message.replaceAll('{الاسم}', first) : message.replace(/\s*\{الاسم\}/g, '')
}

export function waLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}

/** A first draft of the ad text for a trip; staff edit it before sending. */
export function draftMessage(trip: { name: string; departLabel: string; seatsLeft: number | null } | null, coupon?: { code: string; amount: number } | null): string {
  const lines = ['السلام عليكم {الاسم}،']
  if (trip) {
    lines.push(`رحلة عمرة من الدوحة «${trip.name}» تنطلق ${trip.departLabel} بالحافلة.`)
    if (trip.seatsLeft !== null && trip.seatsLeft > 0 && trip.seatsLeft <= 15) lines.push(`المقاعد المتبقية ${trip.seatsLeft} فقط.`)
  } else lines.push('حملة سراج الحرمين تفتح باب التسجيل لرحلات العمرة القادمة من الدوحة.')
  if (coupon) lines.push(`اكتب كود الخصم ${coupon.code} عند الحجز ووفّر ${coupon.amount} ريال.`)
  lines.push('للتفاصيل والحجز: https://sirajumrah.com', 'حملة سراج الحرمين للعمرة')
  return lines.join('\n')
}
