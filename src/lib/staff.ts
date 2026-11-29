import { LOCK_MINUTES, MAX_FAILED_LOGINS, hashSecret, verifySecret, type Role } from './auth'
import type { Db } from './db'

export const MIN_PASSWORD_LENGTH = 10

export interface StaffMember { id: string; name: string; role: Role; must_change: number }

export const ROLES: Role[] = ['admin', 'booking', 'supervisor']
export const ROLE_NAMES: Record<Role, string> = { admin: 'مدير', booking: 'موظف حجز', supervisor: 'مشرف رحلة' }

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
    'SELECT id, name, role, must_change, pass_hash, pass_salt, failed_logins, locked_until FROM staff WHERE email = ? AND active = 1',
    cleanEmail(email),
  )
  if (!row) return { ok: false, error: 'wrong' }
  if (row.locked_until && row.locked_until > now.toISOString()) return { ok: false, error: 'locked' }

  if (await verifySecret(password ?? '', row.pass_hash, row.pass_salt)) {
    await db.run('UPDATE staff SET failed_logins = 0, locked_until = NULL WHERE id = ?', row.id)
    return { ok: true, staff: { id: row.id, name: row.name, role: row.role, must_change: row.must_change } }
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

export interface StaffListRow { id: string; name: string; email: string; role: Role; active: number; must_change: number; created_at: string }
export type StaffActionResult = { ok: true } | { ok: false; error: 'not_found' | 'self' | 'last_admin' | 'invalid' | 'wrong' }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const staffAudit = (actorId: string, action: string, staffId: string, detail?: unknown) => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, 'staff', ?, ?)`,
  params: [crypto.randomUUID(), actorId, action, staffId, detail === undefined ? null : JSON.stringify(detail)],
})

export function listStaff(db: Db): Promise<StaffListRow[]> {
  return db.all<StaffListRow>('SELECT id, name, email, role, active, must_change, created_at FROM staff ORDER BY active DESC, created_at')
}

/** An admin adds a colleague with a starting password the colleague must replace on first sign-in. */
export async function addStaff(
  db: Db, input: { name: string; email: string; role: Role; password: string }, actorId: string,
): Promise<{ ok: true; id: string } | { ok: false; error: 'email_taken' } | { ok: false; error: 'invalid'; fields: Record<string, string> }> {
  const name = (input.name ?? '').trim()
  const email = cleanEmail(input.email)
  const fields: Record<string, string> = {}
  if (!name) fields.name = 'اكتب الاسم'
  if (!EMAIL.test(email)) fields.email = 'اكتب بريدًا إلكترونيًّا صحيحًا'
  if (!ROLES.includes(input.role)) fields.role = 'اختر الصلاحية'
  if ((input.password ?? '').length < MIN_PASSWORD_LENGTH) fields.password = `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields }
  if (await db.first('SELECT 1 AS one FROM staff WHERE email = ?', email)) return { ok: false, error: 'email_taken' }

  const id = crypto.randomUUID()
  const { hash, salt } = await hashSecret(input.password)
  await db.batch([
    { sql: `INSERT INTO staff (id, email, name, role, pass_hash, pass_salt, must_change) VALUES (?, ?, ?, ?, ?, ?, 1)`, params: [id, email, name, input.role, hash, salt] },
    staffAudit(actorId, 'staff.added', id, { role: input.role }),
  ])
  return { ok: true, id }
}

export async function changePassword(db: Db, staffId: string, current: string, next: string): Promise<StaffActionResult> {
  const row = await db.first<{ pass_hash: string; pass_salt: string }>('SELECT pass_hash, pass_salt FROM staff WHERE id = ? AND active = 1', staffId)
  if (!row) return { ok: false, error: 'not_found' }
  if (!(await verifySecret(current ?? '', row.pass_hash, row.pass_salt))) return { ok: false, error: 'wrong' }
  if ((next ?? '').length < MIN_PASSWORD_LENGTH || next === current) return { ok: false, error: 'invalid' }
  const { hash, salt } = await hashSecret(next)
  await db.batch([
    { sql: 'UPDATE staff SET pass_hash = ?, pass_salt = ?, must_change = 0, failed_logins = 0, locked_until = NULL WHERE id = ?', params: [hash, salt, staffId] },
    staffAudit(staffId, 'staff.password_changed', staffId),
  ])
  return { ok: true }
}

/** True when `staffId` is the only active admin, so removing their access would lock everyone out. */
async function isLastAdmin(db: Db, staffId: string): Promise<boolean> {
  const row = await db.first<{ others: number; target: number }>(
    `SELECT (SELECT COUNT(*) FROM staff WHERE role = 'admin' AND active = 1 AND id != ?) AS others,
            (SELECT COUNT(*) FROM staff WHERE role = 'admin' AND active = 1 AND id = ?) AS target`, staffId, staffId)
  return row!.target === 1 && row!.others === 0
}

export async function setStaffActive(db: Db, staffId: string, active: boolean, actorId: string): Promise<StaffActionResult> {
  if (staffId === actorId) return { ok: false, error: 'self' }
  if (!(await db.first('SELECT 1 AS one FROM staff WHERE id = ?', staffId))) return { ok: false, error: 'not_found' }
  if (!active && (await isLastAdmin(db, staffId))) return { ok: false, error: 'last_admin' }
  await db.batch([
    { sql: 'UPDATE staff SET active = ?, failed_logins = 0, locked_until = NULL WHERE id = ?', params: [active ? 1 : 0, staffId] },
    staffAudit(actorId, active ? 'staff.activated' : 'staff.deactivated', staffId),
  ])
  return { ok: true }
}

export async function setStaffRole(db: Db, staffId: string, role: Role, actorId: string): Promise<StaffActionResult> {
  if (!ROLES.includes(role)) return { ok: false, error: 'invalid' }
  if (staffId === actorId) return { ok: false, error: 'self' }
  if (!(await db.first('SELECT 1 AS one FROM staff WHERE id = ?', staffId))) return { ok: false, error: 'not_found' }
  if (role !== 'admin' && (await isLastAdmin(db, staffId))) return { ok: false, error: 'last_admin' }
  await db.batch([
    { sql: 'UPDATE staff SET role = ? WHERE id = ?', params: [role, staffId] },
    staffAudit(actorId, 'staff.role', staffId, { role }),
  ])
  return { ok: true }
}

/** An admin gives a colleague a new starting password, for a forgotten one or a locked account. */
export async function resetStaffPassword(db: Db, staffId: string, password: string, actorId: string): Promise<StaffActionResult> {
  if ((password ?? '').length < MIN_PASSWORD_LENGTH) return { ok: false, error: 'invalid' }
  if (staffId === actorId) return { ok: false, error: 'self' }
  if (!(await db.first('SELECT 1 AS one FROM staff WHERE id = ?', staffId))) return { ok: false, error: 'not_found' }
  const { hash, salt } = await hashSecret(password)
  await db.batch([
    { sql: 'UPDATE staff SET pass_hash = ?, pass_salt = ?, must_change = 1, failed_logins = 0, locked_until = NULL WHERE id = ?', params: [hash, salt, staffId] },
    staffAudit(actorId, 'staff.password_reset', staffId),
  ])
  return { ok: true }
}
