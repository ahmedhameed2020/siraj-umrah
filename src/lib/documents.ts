import { verifySecret } from './auth'
import type { Db } from './db'
import type { BucketLike } from './env'
import { clearAttempts, isLocked, reserveAttempt } from './lockout'
import { notifyStatement } from './notifications'

export type DocumentKind = 'passport' | 'residence' | 'photo' | 'visa'
export type DocumentStatus = 'uploaded' | 'accepted' | 'unclear'
export const KIND_NAMES: Record<DocumentKind, string> = { passport: 'صورة الجواز', residence: 'صورة الإقامة', photo: 'صورة شخصية', visa: 'صورة التأشيرة' }
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024

const KINDS: DocumentKind[] = ['passport', 'residence', 'photo', 'visa']
const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }

/** What each person must provide: a visitor has no residence permit to show, and someone travelling on their own visa shows it too. */
export function requiredKinds(resident: boolean, ownVisa = false): DocumentKind[] {
  return [...(resident ? ['passport', 'residence', 'photo'] as DocumentKind[] : ['passport', 'photo'] as DocumentKind[]), ...(ownVisa ? ['visa' as const] : [])]
}

/** The real type of a file from its first bytes. The name and the browser's claim are not trusted. */
export function sniffType(bytes: Uint8Array): string | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b)
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  if (starts(0x25, 0x50, 0x44, 0x46)) return 'application/pdf'
  return null
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: 'not_found' | 'wrong_code' | 'locked' | 'bad_file' | 'too_large' | 'invalid' }

/**
 * Stores one document for one pilgrim. The caller proves the booking is theirs with its access code;
 * repeated wrong codes lock the booking's uploads for a while, like a login would.
 */
export async function saveDocument(
  db: Db, bucket: BucketLike,
  input: { bookingId: string; accessCode: string; pilgrimId: string; kind: DocumentKind; bytes: Uint8Array },
  now: Date,
): Promise<SaveResult> {
  if (!KINDS.includes(input.kind)) return { ok: false, error: 'invalid' }
  const booking = await db.first<{ trip_id: string; code_hash: string; code_salt: string }>(
    'SELECT trip_id, code_hash, code_salt FROM bookings WHERE id = ?', input.bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  // The attempt is counted before the slow code check, in one statement, so parallel guesses cannot share a count.
  if (!(await reserveAttempt(db, 'bookings', input.bookingId, now))) return { ok: false, error: 'locked' }

  if (!(await verifySecret(String(input.accessCode ?? '').replace(/\D/g, ''), booking.code_hash, booking.code_salt))) {
    return { ok: false, error: (await isLocked(db, 'bookings', input.bookingId, now)) ? 'locked' : 'wrong_code' }
  }
  await clearAttempts(db, 'bookings', input.bookingId)

  return savePilgrimDocument(db, bucket, input)
}

/**
 * Stores a document for a pilgrim on a booking the caller is already known to own
 * (a signed-in pilgrim session, or an access code checked by saveDocument).
 */
export async function savePilgrimDocument(
  db: Db, bucket: BucketLike, input: { bookingId: string; pilgrimId: string; kind: DocumentKind; bytes: Uint8Array },
): Promise<SaveResult> {
  if (!KINDS.includes(input.kind)) return { ok: false, error: 'invalid' }
  const pilgrim = await db.first<{ name_ar: string; trip_id: string }>(
    'SELECT p.name_ar, b.trip_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ? AND p.booking_id = ?', input.pilgrimId, input.bookingId)
  if (!pilgrim) return { ok: false, error: 'not_found' }
  // A file sent again after the office marked the earlier one unclear is announced as such.
  const before = await db.first<{ status: DocumentStatus }>('SELECT status FROM documents WHERE pilgrim_id = ? AND kind = ?', input.pilgrimId, input.kind)
  const stored = await store(db, bucket, { tripId: pilgrim.trip_id, bookingId: input.bookingId, pilgrimId: input.pilgrimId, kind: input.kind, bytes: input.bytes })
  if (stored.ok) {
    const again = before?.status === 'unclear'
    await db.batch([notifyStatement(again ? 'document.reuploaded' : 'document.uploaded', input.bookingId,
      again ? `أعاد رفع ${KIND_NAMES[input.kind]} · ${pilgrim.name_ar}` : `${KIND_NAMES[input.kind]} · ${pilgrim.name_ar}`)])
  }
  return stored
}

/** Checks the file, writes it to the private bucket and records it, replacing any earlier one of the same kind. */
async function store(
  db: Db, bucket: BucketLike, input: { tripId: string; bookingId: string; pilgrimId: string; kind: DocumentKind; bytes: Uint8Array },
): Promise<SaveResult> {
  if (input.bytes.byteLength > MAX_DOCUMENT_BYTES) return { ok: false, error: 'too_large' }
  const type = input.bytes.byteLength ? sniffType(input.bytes) : null
  if (!type) return { ok: false, error: 'bad_file' }

  const previous = await db.first<{ r2_key: string }>('SELECT r2_key FROM documents WHERE pilgrim_id = ? AND kind = ?', input.pilgrimId, input.kind)
  const id = crypto.randomUUID()
  const key = `trips/${input.tripId}/${input.bookingId}/${input.pilgrimId}/${input.kind}-${id}.${EXTENSION[type]}`
  const copy = new Uint8Array(input.bytes).buffer as ArrayBuffer
  await bucket.put(key, copy, { httpMetadata: { contentType: type } })
  await db.batch([
    { sql: `INSERT INTO documents (id, pilgrim_id, kind, r2_key, status, note) VALUES (?, ?, ?, ?, 'uploaded', NULL)
            ON CONFLICT (pilgrim_id, kind) DO UPDATE SET r2_key = excluded.r2_key, status = 'uploaded', note = NULL,
              created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      params: [id, input.pilgrimId, input.kind, key] },
    // A new image of the visa has not been matched yet: in the same step, so no match can land between the two.
    ...(input.kind === 'visa' ? [{ sql: 'DELETE FROM visa_checks WHERE pilgrim_id = ?', params: [input.pilgrimId] }] : []),
  ])
  // The old file stays in storage, so restoring the database to before this upload still finds it.
  if (previous && previous.r2_key !== key) await db.batch([{ sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'file.retired', ?, ?, ?)`, params: [crypto.randomUUID(), null, 'pilgrim', input.pilgrimId, JSON.stringify({ key: previous.r2_key })] }])
  const saved = await db.first<{ id: string }>('SELECT id FROM documents WHERE pilgrim_id = ? AND kind = ?', input.pilgrimId, input.kind)
  return { ok: true, id: saved!.id }
}

/** A staff member attaches a document the pilgrim handed over or sent by WhatsApp. The caller has checked the staff role. */
export async function saveDocumentAsStaff(
  db: Db, bucket: BucketLike, input: { pilgrimId: string; kind: DocumentKind; bytes: Uint8Array }, staffId: string,
): Promise<SaveResult & { bookingId?: string }> {
  if (!KINDS.includes(input.kind)) return { ok: false, error: 'invalid' }
  const pilgrim = await db.first<{ booking_id: string; trip_id: string }>(
    'SELECT p.booking_id, b.trip_id FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ?', input.pilgrimId)
  if (!pilgrim) return { ok: false, error: 'not_found' }
  const stored = await store(db, bucket, { tripId: pilgrim.trip_id, bookingId: pilgrim.booking_id, pilgrimId: input.pilgrimId, kind: input.kind, bytes: input.bytes })
  if (!stored.ok) return stored
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'document.uploaded_by_staff', 'document', ?, ?)`,
    crypto.randomUUID(), staffId, stored.id, JSON.stringify({ kind: input.kind }))
  return { ...stored, bookingId: pilgrim.booking_id }
}

export interface DocumentRow { id: string; pilgrim_id: string; kind: DocumentKind; status: DocumentStatus; note: string | null; created_at: string }

export function documentsFor(db: Db, bookingId: string): Promise<DocumentRow[]> {
  return db.all<DocumentRow>(
    `SELECT d.id, d.pilgrim_id, d.kind, d.status, d.note, d.created_at FROM documents d
     JOIN pilgrims p ON p.id = d.pilgrim_id WHERE p.booking_id = ? ORDER BY d.kind`, bookingId)
}

/** The stored file for staff to look at. Callers must have checked that a staff member is signed in. */
export async function loadDocument(db: Db, bucket: BucketLike, documentId: string): Promise<{ body: ReadableStream; contentType: string } | null> {
  const row = await db.first<{ r2_key: string }>('SELECT r2_key FROM documents WHERE id = ?', documentId)
  if (!row) return null
  const object = await bucket.get(row.r2_key)
  if (!object) return null
  return { body: object.body, contentType: object.httpMetadata?.contentType ?? 'application/octet-stream' }
}

/**
 * `version` is the file's created_at as the reviewer's page showed it. When given, the decision lands only on that
 * file: one replaced after the page loaded is left for a fresh look ('changed') instead of being accepted unseen.
 */
export async function reviewDocument(
  db: Db, documentId: string, status: 'accepted' | 'unclear', staffId: string, note?: string, version?: string,
): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'invalid' | 'changed' }> {
  const reason = (note ?? '').trim()
  if ((status !== 'accepted' && status !== 'unclear') || (status === 'unclear' && !reason)) return { ok: false, error: 'invalid' }
  const doc = await db.first<{ created_at: string }>('SELECT created_at FROM documents WHERE id = ?', documentId)
  if (!doc) return { ok: false, error: 'not_found' }
  if (version && version !== doc.created_at) return { ok: false, error: 'changed' }
  const [updated] = await db.batch([
    { sql: 'UPDATE documents SET status = ?, note = ? WHERE id = ? AND created_at = ?', params: [status, status === 'unclear' ? reason : null, documentId, doc.created_at] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, ?, 'document', ?, ? WHERE EXISTS (SELECT 1 FROM documents WHERE id = ? AND created_at = ?)`,
      params: [crypto.randomUUID(), staffId, `document.${status}`, documentId, reason ? JSON.stringify({ note: reason }) : null, documentId, doc.created_at] },
  ])
  return updated.changes === 1 ? { ok: true } : { ok: false, error: 'changed' }
}
