/**
 * The office's signature and stamp, uploaded once by the owner and printed on every paper the office issues.
 * The pictures live in the private bucket; settings hold their keys.
 */
import { sniffType } from './documents'
import type { Db } from './db'
import type { BucketLike } from './env'

export type SealKind = 'signature' | 'stamp'
export const SEAL_NAMES: Record<SealKind, string> = { signature: 'التوقيع', stamp: 'ختم المكتب' }
export const MAX_SEAL_BYTES = 2 * 1024 * 1024
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
const settingKey = (kind: SealKind) => `seal_${kind}`

export async function saveSeal(db: Db, bucket: BucketLike, kind: SealKind, bytes: Uint8Array, staffId: string): Promise<{ ok: true } | { ok: false; error: 'invalid' | 'bad_file' | 'too_large' }> {
  if (!(kind in SEAL_NAMES)) return { ok: false, error: 'invalid' }
  if (bytes.byteLength > MAX_SEAL_BYTES) return { ok: false, error: 'too_large' }
  const type = sniffType(bytes)
  if (!type || !EXT[type]) return { ok: false, error: 'bad_file' }
  const previous = (await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', settingKey(kind)))?.value
  const key = `office/${kind}-${crypto.randomUUID()}.${EXT[type]}`
  await bucket.put(key, new Uint8Array(bytes).buffer as ArrayBuffer, { httpMetadata: { contentType: type } })
  await db.batch([
    { sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', params: [settingKey(kind), key] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'office.seal', 'settings', ?, '{}')`, params: [crypto.randomUUID(), staffId, kind] },
  ])
  // The old picture stays in storage, so restoring the database to before this change still finds it.
  if (previous && previous !== key) await db.batch([{ sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'file.retired', ?, ?, ?)`, params: [crypto.randomUUID(), staffId, 'settings', kind, JSON.stringify({ key: previous })] }])
  return { ok: true }
}

export async function removeSeal(db: Db, bucket: BucketLike, kind: SealKind, staffId: string): Promise<void> {
  const previous = (await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', settingKey(kind)))?.value
  if (!previous) return
  await db.batch([
    { sql: 'DELETE FROM settings WHERE key = ?', params: [settingKey(kind)] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'office.seal_removed', 'settings', ?, '{}')`, params: [crypto.randomUUID(), staffId, kind] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'file.retired', ?, ?, ?)`, params: [crypto.randomUUID(), staffId, 'settings', kind, JSON.stringify({ key: previous })] },
  ])
  void bucket
}

export async function loadSeal(db: Db, bucket: BucketLike, kind: SealKind): Promise<{ body: ReadableStream; contentType: string } | null> {
  if (!(kind in SEAL_NAMES)) return null
  const key = (await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', settingKey(kind)))?.value
  if (!key) return null
  const file = await bucket.get(key)
  return file ? { body: file.body, contentType: file.httpMetadata?.contentType ?? 'image/png' } : null
}
