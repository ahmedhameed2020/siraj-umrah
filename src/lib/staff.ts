import { hashSecret, verifySecret, type Role } from './auth'
import type { Db } from './db'
import { clearAttempts, isLocked as lockedNow, reserveAttempt } from './lockout'
import { cleanPhone } from './validation'
import { grantedTo, roleDefaults, setPermissions, type Perm } from './permissions'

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

let dummy: Promise<{ hash: string; salt: string }> | null = null
/** A hash of nothing in particular, made once, for checking a password against when the email is unknown. */
function dummySecret() {
  dummy ??= hashSecret(crypto.randomUUID())
  return dummy
}

export async function staffLogin(db: Db, email: string, password: string, now: Date): Promise<StaffLoginResult> {
  const row = await db.first<StaffRow>(
    'SELECT id, name, role, must_change, pass_hash, pass_salt, failed_logins, locked_until FROM staff WHERE email = ? AND active = 1',
    cleanEmail(email),
  )
  if (!row) {
    // An unknown email takes as long as a wrong password, so timing does not tell which emails are staff.
    const dummy = await dummySecret()
    await verifySecret(password ?? '', dummy.hash, dummy.salt)
    return { ok: false, error: 'wrong' }
  }
  // The attempt is counted before the slow password check, in one statement, so parallel guesses cannot share a count.
  if (!(await reserveAttempt(db, 'staff', row.id, now))) return { ok: false, error: 'locked' }

  if (await verifySecret(password ?? '', row.pass_hash, row.pass_salt)) {
    await db.run('UPDATE staff SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', now.toISOString(), row.id)
    return { ok: true, staff: { id: row.id, name: row.name, role: row.role, must_change: row.must_change } }
  }
  return { ok: false, error: (await lockedNow(db, 'staff', row.id, now)) ? 'locked' : 'wrong' }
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

export interface StaffListRow {
  id: string; name: string; email: string; phone: string | null; role: Role; active: number; must_change: number
  created_at: string; last_login_at: string | null; locked_until: string | null; failed_logins: number
}
export type StaffActionResult = { ok: true } | { ok: false; error: 'not_found' | 'self' | 'last_admin' | 'invalid' | 'wrong' | 'locked' | 'email_taken' | 'name' | 'email' | 'phone' }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** An optional colleague phone: '' when left empty, false when too short to dial. */
function staffPhone(value?: string): string | false {
  const phone = cleanPhone(value)
  if (!phone) return ''
  return phone.replace(/\D/g, '').length >= 10 ? phone : false
}
const staffAudit = (actorId: string, action: string, staffId: string, detail?: unknown) => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, 'staff', ?, ?)`,
  params: [crypto.randomUUID(), actorId, action, staffId, detail === undefined ? null : JSON.stringify(detail)],
})

const LIST_COLUMNS = 'id, name, email, phone, role, active, must_change, created_at, last_login_at, locked_until, failed_logins'

export function listStaff(db: Db): Promise<StaffListRow[]> {
  return db.all<StaffListRow>(`SELECT ${LIST_COLUMNS} FROM staff ORDER BY active DESC, created_at`)
}

export function getStaffMember(db: Db, staffId: string): Promise<StaffListRow | null> {
  return db.first<StaffListRow>(`SELECT ${LIST_COLUMNS} FROM staff WHERE id = ?`, staffId)
}

/** Locked out right now by too many wrong passwords. */
export const isLocked = (s: Pick<StaffListRow, 'locked_until'>, now: Date) => !!s.locked_until && s.locked_until > now.toISOString()

/** An admin adds a colleague with a starting password the colleague must replace on first sign-in. */
export async function addStaff(
  db: Db, input: { name: string; email: string; role: Role; password: string; phone?: string }, actorId: string,
): Promise<{ ok: true; id: string } | { ok: false; error: 'email_taken' } | { ok: false; error: 'invalid'; fields: Record<string, string> }> {
  const name = (input.name ?? '').trim()
  const email = cleanEmail(input.email)
  const fields: Record<string, string> = {}
  if (!name) fields.name = 'اكتب الاسم'
  if (!EMAIL.test(email)) fields.email = 'اكتب بريدًا إلكترونيًّا صحيحًا'
  if (!ROLES.includes(input.role)) fields.role = 'اختر الصلاحية'
  if ((input.password ?? '').length < MIN_PASSWORD_LENGTH) fields.password = `كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل`
  const phone = staffPhone(input.phone)
  if (phone === false) fields.phone = 'رقم الجوال غير مكتمل'
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields }
  if (await db.first('SELECT 1 AS one FROM staff WHERE email = ?', email)) return { ok: false, error: 'email_taken' }

  const id = crypto.randomUUID()
  const { hash, salt } = await hashSecret(input.password)
  await db.batch([
    { sql: `INSERT INTO staff (id, email, name, role, pass_hash, pass_salt, must_change, phone) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`, params: [id, email, name, input.role, hash, salt, phone || null] },
    staffAudit(actorId, 'staff.added', id, { role: input.role }),
  ])
  return { ok: true, id }
}

export async function changePassword(db: Db, staffId: string, current: string, next: string): Promise<StaffActionResult> {
  const row = await db.first<{ pass_hash: string; pass_salt: string }>('SELECT pass_hash, pass_salt FROM staff WHERE id = ? AND active = 1', staffId)
  if (!row) return { ok: false, error: 'not_found' }
  // Guessing the current password here counts against the same lock as the login form.
  if (!(await reserveAttempt(db, 'staff', staffId, new Date()))) return { ok: false, error: 'locked' }
  if (!(await verifySecret(current ?? '', row.pass_hash, row.pass_salt))) return { ok: false, error: (await lockedNow(db, 'staff', staffId, new Date())) ? 'locked' : 'wrong' }
  if ((next ?? '').length < MIN_PASSWORD_LENGTH || next === current) { await clearAttempts(db, 'staff', staffId); return { ok: false, error: 'invalid' } }
  const { hash, salt } = await hashSecret(next)
  await db.batch([
    { sql: 'UPDATE staff SET pass_hash = ?, pass_salt = ?, must_change = 0, failed_logins = 0, locked_until = NULL WHERE id = ?', params: [hash, salt, staffId] },
    staffAudit(staffId, 'staff.password_changed', staffId),
    // Every device that had notices on stops receiving them: a new password must cut off a lost phone too.
    { sql: 'DELETE FROM push_subscriptions WHERE staff_id = ?', params: [staffId] },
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
    // A deactivated account's devices are forgotten, so turning it back on later does not resume notices to them.
    ...(active ? [] : [{ sql: 'DELETE FROM push_subscriptions WHERE staff_id = ?', params: [staffId] }]),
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
    { sql: 'DELETE FROM push_subscriptions WHERE staff_id = ?', params: [staffId] },
  ])
  return { ok: true }
}

/** An admin corrects a colleague's name, email or phone. */
export async function updateStaffDetails(
  db: Db, staffId: string, input: { name: string; email: string; phone?: string }, actorId: string,
): Promise<StaffActionResult> {
  if (staffId === actorId) return { ok: false, error: 'self' }
  const name = (input.name ?? '').trim()
  const email = cleanEmail(input.email)
  const phone = staffPhone(input.phone)
  if (!name) return { ok: false, error: 'name' }
  if (!EMAIL.test(email)) return { ok: false, error: 'email' }
  if (phone === false) return { ok: false, error: 'phone' }
  const current = await db.first<{ name: string; email: string; phone: string | null }>('SELECT name, email, phone FROM staff WHERE id = ?', staffId)
  if (!current) return { ok: false, error: 'not_found' }
  if (await db.first('SELECT 1 AS one FROM staff WHERE email = ? AND id != ?', email, staffId)) return { ok: false, error: 'email_taken' }
  const changed = (['name', 'email', 'phone'] as const).filter((k) => (current[k] ?? '') !== ({ name, email, phone } as Record<string, string>)[k])
  if (!changed.length) return { ok: true }
  await db.batch([
    { sql: 'UPDATE staff SET name = ?, email = ?, phone = ? WHERE id = ?', params: [name, email, phone || null, staffId] },
    staffAudit(actorId, 'staff.details', staffId, { fields: changed }),
  ])
  return { ok: true }
}

/** An admin lifts the lock that too many wrong passwords put on a colleague's account. */
export async function unlockStaff(db: Db, staffId: string, actorId: string): Promise<StaffActionResult> {
  if (staffId === actorId) return { ok: false, error: 'self' }
  if (!(await db.first('SELECT 1 AS one FROM staff WHERE id = ?', staffId))) return { ok: false, error: 'not_found' }
  await db.batch([
    { sql: 'UPDATE staff SET failed_logins = 0, locked_until = NULL WHERE id = ?', params: [staffId] },
    staffAudit(actorId, 'staff.unlocked', staffId),
  ])
  return { ok: true }
}

export interface StaffActivityEntry { at: string; text: string; by: string | null }

const ACCOUNT_TEXT: Record<string, string> = {
  'staff.added': 'أُنشئ الحساب', 'staff.activated': 'فُعِّل الحساب', 'staff.deactivated': 'عُطِّل الحساب',
  'staff.password_changed': 'غيّر كلمة المرور', 'staff.password_reset': 'عُيِّنت له كلمة مرور مؤقتة جديدة',
  'staff.permissions': 'تغيّرت صلاحيات التأشيرات', 'staff.role': 'تغيّر دوره', 'staff.details': 'عُدِّلت بياناته', 'staff.unlocked': 'فُكّ قفل الدخول',
}
const DONE_TEXT: Record<string, string> = {
  'booking.payment': 'سجّل دفعة', 'booking.refund': 'سجّل استردادًا', 'booking.amount': 'عدّل قيمة الحجز',
  'booking.cancelled': 'ألغى حجزًا', 'booking.reopened': 'أعاد فتح حجز', 'booking.deleted': 'حذف حجزًا', 'booking.note': 'أضاف ملاحظة',
  'booking.code_reset': 'أنشأ رمز دخول لمعتمر', 'booking.login_unlocked': 'فتح دخول معتمر', 'booking.bus': 'غيّر حافلة حجز',
  'booking.room': 'غيّر نوع غرفة', 'booking.placement': 'حدّث الغرفة والحافلة', 'booking.companion_added': 'أضاف مرافقًا',
  'booking.companion_removed': 'حذف مرافقًا', 'booking.originals_in': 'استلم مستندات أصلية', 'booking.originals_out': 'سلّم مستندًا أصليًّا',
  'booking.imported': 'استورد قائمة حجوزات', 'booking.created': 'أضاف حجزًا',
  'pilgrim.updated': 'عدّل بيانات معتمر', 'pilgrim.room': 'وزّع معتمرًا على غرفة', 'pilgrim.seat': 'حدّد مقعدًا لمعتمر',
  'pilgrim.visa': 'غيّر حالة تأشيرة', 'pilgrim.visa_details': 'حفظ بيانات التأشيرة', 'pilgrim.completed': 'أكمل بيانات معتمر',
  'document.accepted': 'قبل وثيقة', 'document.unclear': 'طلب وثيقة أوضح', 'document.uploaded_by_staff': 'رفع وثيقة لمعتمر',
  'trip.created': 'أنشأ رحلة', 'trip.updated': 'عدّل رحلة', 'trip.child_band': 'عدّل أسعار الأطفال', 'trip.child_band_removed': 'حذف فئة أطفال',
  'hotel.added': 'أضاف فندقًا', 'hotel.removed': 'حذف فندقًا', 'hotel.renamed': 'غيّر اسم فندق',
  'room.added': 'أضاف غرفة', 'room.removed': 'حذف غرفة', 'bus.added': 'أضاف حافلة', 'bus.removed': 'حذف حافلة', 'bus.details': 'عدّل بيانات حافلة',
  'visa.checked': 'تحقّق من تأشيرة', 'visa.assign': 'وزّع طلبات تأشيرة',
}

/**
 * What a colleague did, and what was done to their account, newest first, in plain words.
 * Never amounts: the log shows that a payment was recorded and on which booking, not how much.
 */
export async function staffActivity(db: Db, staffId: string, limit = 30): Promise<StaffActivityEntry[]> {
  const rows = await db.all<{ created_at: string; action: string; entity: string; target: string; actor: string | null; by: string | null; number: string | null }>(
    `SELECT a.created_at, a.action, a.entity, a.entity_id AS target, a.staff_id AS actor, s.name AS by,
            COALESCE(b.number, pb.number, db2.number) AS number
       FROM audit_log a
       LEFT JOIN staff s ON s.id = a.staff_id
       LEFT JOIN bookings b ON a.entity = 'booking' AND b.id = a.entity_id
       LEFT JOIN pilgrims p ON a.entity = 'pilgrim' AND p.id = a.entity_id
       LEFT JOIN bookings pb ON pb.id = p.booking_id
       LEFT JOIN documents d ON a.entity = 'document' AND d.id = a.entity_id
       LEFT JOIN pilgrims dp ON dp.id = d.pilgrim_id
       LEFT JOIN bookings db2 ON db2.id = dp.booking_id
      WHERE a.staff_id = ? OR (a.entity = 'staff' AND a.entity_id = ?)
      ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`, staffId, staffId, limit)
  return rows.map((r) => {
    const onAccount = r.entity === 'staff' && r.target === staffId
    const own = r.actor === staffId
    if (onAccount) return { at: r.created_at, text: ACCOUNT_TEXT[r.action] ?? 'تغيّر في الحساب', by: own ? null : r.by }
    if (r.entity === 'staff') return { at: r.created_at, text: 'غيّر حساب موظف آخر', by: null }
    const base = DONE_TEXT[r.action] ?? 'عملية في النظام'
    return { at: r.created_at, text: r.number ? `${base} · ${r.number}` : base, by: null }
  })
}

/**
 * One save for a colleague's role and extra visa rights. The role changes first (with its guards),
 * then the extras are stored without the rights the new role already brings. An admin needs no extras.
 */
export async function saveAccess(db: Db, staffId: string, role: Role, perms: Perm[], actor: StaffMember): Promise<StaffActionResult> {
  if (staffId === actor.id) return { ok: false, error: 'self' }
  const current = await db.first<{ role: Role }>('SELECT role FROM staff WHERE id = ?', staffId)
  if (!current) return { ok: false, error: 'not_found' }
  if (current.role !== role) {
    const changed = await setStaffRole(db, staffId, role, actor.id)
    if (!changed.ok) return changed
  }
  if (role === 'admin') {
    await db.run('DELETE FROM staff_permissions WHERE staff_id = ?', staffId)
    return { ok: true }
  }
  const base = roleDefaults(role)
  const extra = perms.filter((p) => !base.has(p))
  const before = (await grantedTo(db, staffId)).filter((p) => !base.has(p))
  if (current.role === role && before.length === extra.length && extra.every((p) => before.includes(p))) return { ok: true }
  const saved = await setPermissions(db, staffId, extra, actor)
  return saved.ok ? { ok: true } : { ok: false, error: saved.error === 'forbidden' ? 'invalid' : saved.error }
}
