import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { PILGRIM_SESSION_DAYS, STAFF_SESSION_HOURS, readSession, signSession, type Role } from './auth'
import type { Db } from './db'
import { getEnv } from './env'
import { sessionKey, type StaffMember } from './staff'

const STAFF_COOKIE = 'siraj_staff'
const PILGRIM_COOKIE = 'siraj_booking'

/** The server's signing key, for sessions and form tokens. */
export async function signingKey(db: Db): Promise<string> {
  return key(db)
}

async function key(db: Db): Promise<string> {
  return sessionKey(db, (await getEnv()).SESSION_SECRET || undefined)
}

export async function startStaffSession(db: Db, staff: StaffMember): Promise<void> {
  const maxAge = STAFF_SESSION_HOURS * 3600
  const token = await signSession({ kind: 'staff', id: staff.id, role: staff.role, exp: Date.now() + maxAge * 1000 }, await key(db))
  ;(await cookies()).set(STAFF_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge })
}

export async function endStaffSession(): Promise<void> {
  (await cookies()).delete(STAFF_COOKIE)
}

/** The signed-in staff member, re-checked against the database so a deactivated account loses access at once. */
export async function getStaff(db: Db): Promise<StaffMember | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value
  if (!token) return null
  const session = await readSession(token, await key(db))
  if (!session || session.kind !== 'staff') return null
  return db.first<StaffMember>('SELECT id, name, role, must_change FROM staff WHERE id = ? AND active = 1', session.id)
}

export async function requireStaff(db: Db, roles?: Role[], options: { allowMustChange?: boolean } = {}): Promise<StaffMember> {
  const staff = await getStaff(db)
  if (!staff) redirect('/admin/login')
  // A starting password set by someone else must be replaced before anything else is shown.
  if (staff.must_change && !options.allowMustChange) redirect('/admin/password')
  if (roles && !roles.includes(staff.role)) redirect('/admin')
  return staff
}

/** Remembers on this device which booking the pilgrim opened, so they need the access code only once. */
export async function startPilgrimSession(db: Db, bookingId: string): Promise<void> {
  const maxAge = PILGRIM_SESSION_DAYS * 86_400
  const token = await signSession({ kind: 'pilgrim', id: bookingId, exp: Date.now() + maxAge * 1000 }, await key(db))
  ;(await cookies()).set(PILGRIM_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge })
}

export async function endPilgrimSession(): Promise<void> {
  (await cookies()).delete(PILGRIM_COOKIE)
}

/** The booking this device is signed in to, or null. */
export async function getPilgrimBooking(db: Db): Promise<string | null> {
  const token = (await cookies()).get(PILGRIM_COOKIE)?.value
  if (!token) return null
  const session = await readSession(token, await key(db))
  return session && session.kind === 'pilgrim' ? session.id : null
}
