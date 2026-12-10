import type { Db, SqlStatement } from './db'
import { sniffType } from './documents'
import type { BucketLike } from './env'
import { getPrefs } from './inbox'
import { getVapid, pushOne, type Fetcher } from './push'

/*
 * A pilgrim's own transfer receipt (ADR-010). The pilgrim uploads it from /pay; the booking waits in «review»;
 * the admin opens it from the inbox, records the payment the usual way, then marks the receipt accepted — or rejects
 * it with a reason, and the booking goes back to waiting for payment. Accepting records no money by itself.
 */

export type ClaimStatus = 'new' | 'accepted' | 'rejected'
export const MAX_CLAIM_BYTES = 5 * 1024 * 1024
const MAX_NOTE = 300
const MAX_AMOUNT = 1_000_000

/** Every Arabic string of this feature, in one place for Phase 2 (en/ur). */
export const CLAIM_WORDS = {
  pushTitle: 'إيصال تحويل',
  replaced: 'استُبدل',
  status: { new: 'قيد المراجعة', accepted: 'اعتُمد', rejected: 'مرفوض' } as Record<ClaimStatus, string>,
}

/** The real type of a receipt from its first bytes: a JPEG, PNG, WebP, HEIC/HEIF photo (iPhone) or a PDF. */
export function sniffClaimType(bytes: Uint8Array): string | null {
  const known = sniffType(bytes)
  if (known) return known
  // ISO-BMFF: [size]['ftyp'][major brand]
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11])
    if (['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'].includes(brand)) return 'image/heic'
    if (['mif1', 'msf1', 'heif'].includes(brand)) return 'image/heif'
  }
  return null
}

export type ClaimError = 'not_found' | 'closed' | 'bad_file' | 'too_large' | 'invalid'
export type ClaimResult = { ok: true; id: string } | { ok: false; error: ClaimError }

const audit = (staffId: string | null, action: string, claimId: string, detail: Record<string, unknown>, at: string): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, 'payment_claim', ?, ?, ?)`,
  params: [crypto.randomUUID(), staffId, action, claimId, JSON.stringify(detail), at],
})

/**
 * Stores one receipt for a booking the caller already knows is the pilgrim's (signed-in session).
 * `contentType` is the browser's claim and is not trusted: the bytes decide. A receipt still waiting replaces
 * the older one (marked rejected «استُبدل»), so there is one open receipt per booking. A booking waiting for
 * payment moves to «review»; any other live status stays as it is.
 */
export async function createClaim(
  db: Db, bucket: BucketLike, bookingId: string, bytes: Uint8Array, contentType: string,
  amount: number | null, note: string, now: Date,
): Promise<ClaimResult> {
  void contentType
  const text = String(note ?? '').trim()
  if (text.length > MAX_NOTE) return { ok: false, error: 'invalid' }
  if (amount !== null && (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT)) return { ok: false, error: 'invalid' }
  if (bytes.byteLength > MAX_CLAIM_BYTES) return { ok: false, error: 'too_large' }
  const type = bytes.byteLength ? sniffClaimType(bytes) : null
  if (!type) return { ok: false, error: 'bad_file' }
  const booking = await db.first<{ status: string }>('SELECT status FROM bookings WHERE id = ?', bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (!['pending', 'review', 'paid'].includes(booking.status)) return { ok: false, error: 'closed' }

  const id = crypto.randomUUID()
  const key = `claims/${bookingId}/${id}`
  await bucket.put(key, new Uint8Array(bytes).buffer as ArrayBuffer, { httpMetadata: { contentType: type } })
  const at = now.toISOString()
  const older = await db.all<{ id: string }>(`SELECT id FROM payment_claims WHERE booking_id = ? AND status = 'new'`, bookingId)
  await db.batch([
    ...older.flatMap((o): SqlStatement[] => [
      { sql: `UPDATE payment_claims SET status = 'rejected', decided_at = ?, decided_by = NULL WHERE id = ? AND status = 'new'`, params: [at, o.id] },
      audit(null, 'claim.replaced', o.id, { bookingId, by: id, note: CLAIM_WORDS.replaced }, at),
    ]),
    { sql: `INSERT INTO payment_claims (id, booking_id, r2_key, content_type, amount, note, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'new', ?)`,
      params: [id, bookingId, key, type, amount, text || null, at] },
    { sql: `UPDATE bookings SET status = 'review' WHERE id = ? AND status = 'pending'`, params: [bookingId] },
    audit(null, 'claim.submitted', id, { bookingId, amount }, at),
  ])
  return { ok: true, id }
}

export interface Claim {
  id: string; booking_id: string; content_type: string; amount: number | null; note: string | null; status: ClaimStatus
  created_at: string; decided_at: string | null; decided_by: string | null; decided_name: string | null
  /** Why it was rejected: the staff member's reason, or «استُبدل» when a newer receipt took its place. */
  decision_note: string | null
}

const CLAIM_COLUMNS = `c.id, c.booking_id, c.content_type, c.amount, c.note, c.status, c.created_at, c.decided_at, c.decided_by, s.name AS decided_name,
  (SELECT json_extract(a.detail, '$.note') FROM audit_log a WHERE a.entity = 'payment_claim' AND a.entity_id = c.id
     AND a.action IN ('claim.rejected', 'claim.replaced') ORDER BY a.created_at DESC, a.rowid DESC LIMIT 1) AS decision_note`

/** Every receipt of one booking, newest first. */
export function claimsForBooking(db: Db, bookingId: string): Promise<Claim[]> {
  return db.all<Claim>(
    `SELECT ${CLAIM_COLUMNS} FROM payment_claims c LEFT JOIN staff s ON s.id = c.decided_by
     WHERE c.booking_id = ? ORDER BY c.created_at DESC, c.rowid DESC`, bookingId)
}

/** The receipt still waiting on this booking, if any (what the pilgrim's /pay shows as «قيد المراجعة»). */
export async function openClaimFor(db: Db, bookingId: string): Promise<{ id: string; created_at: string; amount: number | null } | null> {
  return db.first(`SELECT id, created_at, amount FROM payment_claims WHERE booking_id = ? AND status = 'new' ORDER BY created_at DESC LIMIT 1`, bookingId)
}

export interface OpenClaim { id: string; booking_id: string; number: string; lead_name: string; amount: number | null; created_at: string }

/** Receipts waiting for the admin, oldest first. */
export function listOpenClaims(db: Db): Promise<OpenClaim[]> {
  return db.all<OpenClaim>(
    `SELECT c.id, c.booking_id, b.number, COALESCE(l.name_ar, '') AS lead_name, c.amount, c.created_at
     FROM payment_claims c JOIN bookings b ON b.id = c.booking_id
     LEFT JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
     WHERE c.status = 'new' ORDER BY c.created_at, c.rowid`)
}

export type DecideResult = { ok: true; bookingId: string } | { ok: false; error: 'not_found' | 'decided' | 'invalid' }

/**
 * The admin checked the receipt. Records no money: the payment is recorded through the usual form. A booking left in
 * «review» goes back to «pending» once a confirmed payment stands against it (a part payment); with none it stays in
 * review so a deadline cannot expire it while the money is on its way to the books.
 */
export async function acceptClaim(db: Db, id: string, staffId: string, now: Date = new Date()): Promise<DecideResult> {
  const claim = await db.first<{ booking_id: string; status: ClaimStatus }>('SELECT booking_id, status FROM payment_claims WHERE id = ?', id)
  if (!claim) return { ok: false, error: 'not_found' }
  if (claim.status !== 'new') return { ok: false, error: 'decided' }
  const at = now.toISOString()
  await db.batch([
    { sql: `UPDATE payment_claims SET status = 'accepted', decided_at = ?, decided_by = ? WHERE id = ? AND status = 'new'`, params: [at, staffId, id] },
    { sql: `UPDATE bookings SET status = 'pending' WHERE id = ? AND status = 'review'
              AND EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = bookings.id AND p.status = 'confirmed')`, params: [claim.booking_id] },
    audit(staffId, 'claim.accepted', id, { bookingId: claim.booking_id }, at),
  ])
  return { ok: true, bookingId: claim.booking_id }
}

/** Not a valid transfer: say why. The booking goes back to waiting for payment. */
export async function rejectClaim(db: Db, id: string, staffId: string, note: string, now: Date = new Date()): Promise<DecideResult> {
  const reason = String(note ?? '').trim()
  if (!reason || reason.length > MAX_NOTE) return { ok: false, error: 'invalid' }
  const claim = await db.first<{ booking_id: string; status: ClaimStatus }>('SELECT booking_id, status FROM payment_claims WHERE id = ?', id)
  if (!claim) return { ok: false, error: 'not_found' }
  if (claim.status !== 'new') return { ok: false, error: 'decided' }
  const at = now.toISOString()
  await db.batch([
    { sql: `UPDATE payment_claims SET status = 'rejected', decided_at = ?, decided_by = ? WHERE id = ? AND status = 'new'`, params: [at, staffId, id] },
    { sql: `UPDATE bookings SET status = 'pending' WHERE id = ? AND status = 'review'
              AND NOT EXISTS (SELECT 1 FROM payment_claims c WHERE c.booking_id = bookings.id AND c.status = 'new')`, params: [claim.booking_id] },
    audit(staffId, 'claim.rejected', id, { bookingId: claim.booking_id, note: reason }, at),
  ])
  return { ok: true, bookingId: claim.booking_id }
}

/** The stored receipt for staff to look at. Callers must have checked that an admin is signed in. */
export async function loadClaimFile(db: Db, bucket: BucketLike, id: string): Promise<{ body: ReadableStream; contentType: string } | null> {
  const row = await db.first<{ r2_key: string; content_type: string }>('SELECT r2_key, content_type FROM payment_claims WHERE id = ?', id)
  if (!row) return null
  const object = await bucket.get(row.r2_key)
  if (!object) return null
  return { body: object.body, contentType: object.httpMetadata?.contentType ?? row.content_type }
}

/**
 * Tells the phones of every active admin who left the «money» switch on that a receipt came in. Money is the
 * owner's, so booking staff and supervisors are never sent this. Never throws: the receipt waits in the inbox anyway.
 */
export async function pushClaim(db: Db, claimId: string, fetcher?: Fetcher): Promise<{ sent: number; failed: number; gone: number }> {
  const out = { sent: 0, failed: 0, gone: 0 }
  try {
    const claim = await db.first<{ booking_id: string; number: string; lead_name: string | null; amount: number | null }>(
      `SELECT c.booking_id, b.number, l.name_ar AS lead_name, c.amount FROM payment_claims c JOIN bookings b ON b.id = c.booking_id
       LEFT JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 WHERE c.id = ?`, claimId)
    if (!claim) return out
    const subs = await db.all<{ id: string; endpoint: string; p256dh: string; auth: string; staff_id: string }>(
      `SELECT s.id, s.endpoint, s.p256dh, s.auth, s.staff_id FROM push_subscriptions s JOIN staff st ON st.id = s.staff_id
       WHERE s.staff_id IS NOT NULL AND st.active = 1 AND st.role = 'admin' ORDER BY s.created_at`)
    if (!subs.length) return out
    const wants = new Map<string, boolean>()
    for (const id of new Set(subs.map((s) => s.staff_id))) wants.set(id, (await getPrefs(db, id)).push.money !== false)
    const body = [claim.lead_name, claim.number, claim.amount ? `${claim.amount} ر.ق` : ''].filter(Boolean).join(' · ')
    const data = JSON.stringify({ title: CLAIM_WORDS.pushTitle, body, url: `/admin/bookings/${claim.booking_id}?tab=pay` })
    const vapid = await getVapid(db)
    for (const s of subs.filter((x) => wants.get(x.staff_id))) {
      const r = await pushOne(db, vapid, s, data, fetcher)
      if (r === 'sent') out.sent++; else if (r === 'gone') out.gone++; else out.failed++
    }
    return out
  } catch (e) {
    console.error('pushClaim failed', e)
    return out
  }
}
