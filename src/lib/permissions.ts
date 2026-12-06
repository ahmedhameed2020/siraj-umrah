/**
 * Fine-grained rights for visa work, layered over the three roles without changing them.
 * The owner holds everything. Booking staff can see and prepare; supervisors can see. The owner grants
 * a colleague more (submitting, verifying, managing), and each right brings the rights it depends on.
 * None of these opens money: finance stays with the owner's role.
 */
import type { Role } from './auth'
import type { Db } from './db'
import type { StaffMember } from './staff'

export type Perm = 'visa.view' | 'visa.prepare' | 'visa.submit' | 'visa.verify' | 'visa.manage'
export const PERMS: Perm[] = ['visa.view', 'visa.prepare', 'visa.submit', 'visa.verify', 'visa.manage']
export const PERM_NAMES: Record<Perm, string> = {
  'visa.view': 'يرى مركز التأشيرات',
  'visa.prepare': 'يجهّز الطلبات ودفعات العمل',
  'visa.submit': 'يقدّم الطلبات ويسجّل نتيجة التقديم',
  'visa.verify': 'يسجّل التأشيرات الصادرة والمرفوضة',
  'visa.manage': 'يدير مركز التأشيرات كاملًا',
}
const BRINGS: Record<Perm, Perm[]> = {
  'visa.view': [],
  'visa.prepare': ['visa.view'],
  'visa.submit': ['visa.prepare', 'visa.view'],
  'visa.verify': ['visa.view'],
  'visa.manage': ['visa.view', 'visa.prepare', 'visa.submit', 'visa.verify'],
}
const BY_ROLE: Record<Role, Perm[]> = { admin: PERMS, booking: ['visa.view', 'visa.prepare'], supervisor: ['visa.view'] }

function expand(perms: Iterable<Perm>): Set<Perm> {
  const out = new Set<Perm>()
  for (const p of perms) { out.add(p); for (const q of BRINGS[p] ?? []) out.add(q) }
  return out
}

/** What a role brings without any grant. */
export const roleDefaults = (role: Role): Set<Perm> => expand(BY_ROLE[role])

/** What this staff member may do in visa work right now: an inactive account holds nothing. */
export async function permissionsOf(db: Db, staff: Pick<StaffMember, 'id'>): Promise<Set<Perm>> {
  const row = await db.first<{ role: Role }>('SELECT role FROM staff WHERE id = ? AND active = 1', staff.id)
  if (!row) return new Set()
  const granted = await db.all<{ perm: Perm }>('SELECT perm FROM staff_permissions WHERE staff_id = ?', staff.id)
  return expand([...BY_ROLE[row.role], ...granted.map((g) => g.perm)])
}

export async function can(db: Db, staff: Pick<StaffMember, 'id'>, perm: Perm): Promise<boolean> {
  return (await permissionsOf(db, staff)).has(perm)
}

/** The extra rights granted beyond the role, as stored. */
export async function grantedTo(db: Db, staffId: string): Promise<Perm[]> {
  return (await db.all<{ perm: Perm }>('SELECT perm FROM staff_permissions WHERE staff_id = ? ORDER BY perm', staffId)).map((r) => r.perm)
}

/** The owner sets a colleague's extra visa rights, replacing the earlier set. */
export async function setPermissions(db: Db, staffId: string, perms: Perm[], actor: StaffMember): Promise<{ ok: true } | { ok: false; error: 'forbidden' | 'invalid' | 'not_found' }> {
  if (actor.role !== 'admin') return { ok: false, error: 'forbidden' }
  if (!perms.every((p) => PERMS.includes(p))) return { ok: false, error: 'invalid' }
  const target = await db.first<{ role: Role }>('SELECT role FROM staff WHERE id = ?', staffId)
  if (!target) return { ok: false, error: 'not_found' }
  if (target.role === 'admin') return { ok: false, error: 'invalid' }
  const unique = [...new Set(perms)]
  await db.batch([
    { sql: 'DELETE FROM staff_permissions WHERE staff_id = ?', params: [staffId] },
    ...unique.map((p) => ({ sql: 'INSERT INTO staff_permissions (staff_id, perm, granted_by) VALUES (?, ?, ?)', params: [staffId, p, actor.id] })),
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'staff.permissions', 'staff', ?, ?)`,
      params: [crypto.randomUUID(), actor.id, staffId, JSON.stringify({ perms: unique })] },
  ])
  return { ok: true }
}
