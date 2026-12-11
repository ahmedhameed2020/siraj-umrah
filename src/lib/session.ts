import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { PILGRIM_SESSION_DAYS, STAFF_SESSION_HOURS, hmac, readSession, signSession, type Role } from './auth'
import type { Db } from './db'
import { getEnv } from './env'
import { phoneKey } from './portal'
import { normalizeDigits } from './rules'
import { sessionStamp } from './stamp'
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
  const token = await signSession({ kind: 'staff', id: staff.id, role: staff.role, v: (await sessionStamp(db, 'staff', staff.id)) ?? '', exp: Date.now() + maxAge * 1000 }, await key(db))
  ;(await cookies()).set(STAFF_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge })
}

export async function endStaffSession(): Promise<void> {
  (await cookies()).delete(STAFF_COOKIE)
}

/** The signed-in staff member, re-checked against the database so a deactivated account loses access at once. */
export async function getStaff(db: Db, options: { ignoreStamp?: boolean } = {}): Promise<StaffMember | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value
  if (!token) return null
  const session = await readSession(token, await key(db))
  if (!session || session.kind !== 'staff') return null
  const row = await db.first<StaffMember & { salt: string }>('SELECT id, name, role, must_change, pass_salt AS salt FROM staff WHERE id = ? AND active = 1', session.id)
  // A password changed since this cookie was issued ends the session.
  if (!row || (!options.ignoreStamp && session.v !== row.salt.slice(0, 12))) return null
  const { salt: _salt, ...staff } = row
  return staff
}

export async function requireStaff(db: Db, roles?: Role[], options: { allowMustChange?: boolean } = {}): Promise<StaffMember> {
  const staff = await getStaff(db)
  if (!staff) redirect('/admin/login')
  // A starting password set by someone else must be replaced before anything else is shown.
  if (staff.must_change && !options.allowMustChange) redirect('/admin/password')
  if (roles && !roles.includes(staff.role)) redirect('/admin')
  return staff
}

/**
 * Remembers on this device which booking the pilgrim opened, so they need the access code only once, and which
 * traveller on it is holding the phone (the one whose ID number signed in) when that is known.
 */
export async function startPilgrimSession(db: Db, bookingId: string, pilgrimId?: string | null, idNumber?: string, phone?: string, options: { typed?: boolean } = {}): Promise<void> {
  const maxAge = PILGRIM_SESSION_DAYS * 86_400
  const id = idNumber ? idKey(idNumber) : ''
  const mobile = phoneKey(phone)
  const signing = await key(db)
  const token = await signSession({
    kind: 'pilgrim', id: bookingId, ...(pilgrimId ? { pid: pilgrimId, ...(id ? { f: await idPrint(id, signing) } : {}) } : {}),
    ...(mobile ? { m: await phonePrint(mobile, signing), ...(options.typed ? { typed: 1 as const } : {}) } : {}),
    v: (await sessionStamp(db, 'pilgrim', bookingId)) ?? '', exp: Date.now() + maxAge * 1000,
  }, signing)
  ;(await cookies()).set(PILGRIM_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge })
}

export async function endPilgrimSession(): Promise<void> {
  (await cookies()).delete(PILGRIM_COOKIE)
}

export interface PilgrimSession {
  bookingId: string
  /** The traveller who signed in on this phone; null for older sessions or one no longer on the booking (then: the lead). */
  pilgrimId: string | null
}

/** An ID or passport number as sign-in compares it (src/lib/portal.ts). */
function idKey(idNumber: string): string {
  return normalizeDigits(idNumber ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** A keyed fingerprint of the ID typed at sign-in, so the cookie holds no usable copy of it. */
async function idPrint(id: string, signing: string): Promise<string> {
  return (await hmac(`pilgrim-id:${id}`, signing)).slice(0, 22)
}

/** A keyed fingerprint of the mobile number typed at sign-in (its last eight digits, as sign-in compares it). */
async function phonePrint(mobile: string, signing: string): Promise<string> {
  return (await hmac(`pilgrim-phone:${mobile}`, signing)).slice(0, 22)
}

async function pilgrimCookie(db: Db) {
  const token = (await cookies()).get(PILGRIM_COOKIE)?.value
  if (!token) return null
  const signing = await key(db)
  const session = await readSession(token, signing)
  if (!session || session.kind !== 'pilgrim') return null
  // A new access code ends every session opened with the old one.
  if (!session.v || session.v !== (await sessionStamp(db, 'pilgrim', session.id))) return null
  // The traveller who signed in on this phone must still be on the booking, with the ID they signed in with:
  // staff removing them, or correcting that ID, ends their session (they sign in again if they still belong here).
  if (typeof session.pid === 'string' && session.pid) {
    const row = await db.first<{ qid: string | null; passport_no: string | null }>(
      'SELECT qid, passport_no FROM pilgrims WHERE id = ? AND booking_id = ?', session.pid, session.id)
    if (!row) return null
    if (typeof session.f === 'string' && session.f) {
      const ids = [row.qid, row.passport_no].map((v) => idKey(v ?? '')).filter(Boolean)
      const prints = await Promise.all(ids.map((v) => idPrint(v, signing)))
      if (!prints.includes(session.f)) return null
    }
  }
  // The mobile number signed in with must still be on the booking: staff correcting a wrong or former number ends
  // the sessions opened with it.
  if (typeof session.m === 'string' && session.m) {
    const phones = await db.all<{ phone: string | null }>('SELECT phone FROM pilgrims WHERE booking_id = ?', session.id)
    const keys = [...new Set(phones.map((p) => phoneKey(p.phone)).filter(Boolean))]
    const prints = await Promise.all(keys.map((k) => phonePrint(k, signing)))
    if (!prints.includes(session.m)) return null
  }
  return session
}

/** Whether this device is signed in to the portal with this mobile number (phoneKey form), typed at sign-in. */
export async function signedInWithPhone(db: Db, mobile: string): Promise<boolean> {
  if (!mobile) return false
  const session = await pilgrimCookie(db)
  if (!session || typeof session.m !== 'string' || !session.m || session.typed) return false
  return session.m === (await phonePrint(mobile, await key(db)))
}

/** The booking this device is signed in to and who is holding the phone, or null. */
export async function getPilgrimSession(db: Db): Promise<PilgrimSession | null> {
  const session = await pilgrimCookie(db)
  if (!session) return null
  const pid = typeof session.pid === 'string' && session.pid ? session.pid : null
  const still = pid ? await db.first('SELECT 1 AS one FROM pilgrims WHERE id = ? AND booking_id = ?', pid, session.id) : null
  return { bookingId: session.id, pilgrimId: still ? pid : null }
}

/** The booking this device is signed in to, or null. */
export async function getPilgrimBooking(db: Db): Promise<string | null> {
  return (await pilgrimCookie(db))?.id ?? null
}
