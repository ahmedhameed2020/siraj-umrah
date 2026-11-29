import { LOCK_MINUTES, MAX_FAILED_LOGINS, hashSecret, verifySecret, type Role } from './auth'
import type { Db } from './db'

export const MIN_PASSWORD_LENGTH = 10

export interface StaffMember { id: string; name: string; role: Role }

export type FirstAdminResult =
  | { ok: true; id: string }
  | { ok: false; error: 'exists' }
  | { ok: false; error: 'invalid'; fields: Record<string, string> }

export type StaffLoginResult = { ok: true; staff: StaffMember } | { ok: false; error: 'wrong' | 'locked' }

const cleanEmail = (email: string) => (email ?? '').trim().toLowerCase()

export async function hasStaff(db: Db): Promise<boolean> {
  return (await db.first('SELECT 1 AS one FROM staff LIMIT 1')) !== null
}

/** Creates the owner's account. Works only while the staff table is empty. */
export async function createFirstAdmin(db: Db, input: { name: string; email: string; password: string }): Promise<FirstAdminResult> {
  const name = (input.name ?? '').trim()
  const email = cleanEmail(input.email)
  const fields: Record<string, string> = {}
  if (!name) fields.name = 'اكتب اسمك'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = 'اكتب بريدًا إلكترونيًّا صحيحًا'
  if ((input.password ?? '').length < MIN_PASSWORD_LENGTH) fields.password = `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields }

  const id = crypto.randomUUID()
  const { hash, salt } = await hashSecret(input.password)
  const { changes } = await db.run(
    `INSERT INTO staff (id, email, name, role, pass_hash, pass_salt)
     SELECT ?, ?, ?, 'admin', ?, ? WHERE NOT EXISTS (SELECT 1 FROM staff)`,
    id, email, name, hash, salt,
  )
  return changes === 1 ? { ok: true, id } : { ok: false, error: 'exists' }
}

interface StaffRow extends StaffMember { pass_hash: string; pass_salt: string; failed_logins: number; locked_until: string | null }

export async function staffLogin(db: Db, email: string, password: string, now: Date): Promise<StaffLoginResult> {
  const row = await db.first<StaffRow>(
    'SELECT id, name, role, pass_hash, pass_salt, failed_logins, locked_until FROM staff WHERE email = ? AND active = 1',
    cleanEmail(email),
  )
  if (!row) return { ok: false, error: 'wrong' }
  if (row.locked_until && row.locked_until > now.toISOString()) return { ok: false, error: 'locked' }

  if (await verifySecret(password ?? '', row.pass_hash, row.pass_salt)) {
    await db.run('UPDATE staff SET failed_logins = 0, locked_until = NULL WHERE id = ?', row.id)
    return { ok: true, staff: { id: row.id, name: row.name, role: row.role } }
  }
  const failed = row.failed_logins + 1
  const lock = failed >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null
  await db.run('UPDATE staff SET failed_logins = ?, locked_until = ? WHERE id = ?', lock ? 0 : failed, lock, row.id)
  return { ok: false, error: lock ? 'locked' : 'wrong' }
}

/**
 * The key that signs session cookies. A configured secret wins; otherwise the app makes its own
 * once and keeps it beside the data it protects, so nobody has to handle a secret by hand.
 */
export async function sessionKey(db: Db, configured?: string): Promise<string> {
  if (configured) return configured
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const fresh = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  await db.run(`INSERT INTO app_secrets (key, value) VALUES ('session_key', ?) ON CONFLICT (key) DO NOTHING`, fresh)
  return (await db.first<{ value: string }>(`SELECT value FROM app_secrets WHERE key = 'session_key'`))!.value
}
