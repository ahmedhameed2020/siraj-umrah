/**
 * The browser connector's side of the platform. The connector never signs in: a staff member who may
 * submit visas starts it from the visa centre, which claims the application and hands over two tokens.
 *
 * - Tokens are signed with their own key (not the session key), name one application and one operation
 *   («fill»: fetch the fields; «result»: report the outcome), live five minutes, and work once.
 * - Every use re-checks the staff member: still active, still allowed to submit, still holding the claim.
 * - Signing out revokes them at once; so does losing the right or the account being switched off.
 * - The fields handed over are the few a visa form needs. Phone, Qatari ID and document images never are.
 * - Nothing here writes passport details to a log.
 */
import { featureState } from './features'
import type { Db } from './db'
import { iso3For } from './mrz'
import { can } from './permissions'
import type { StaffMember } from './staff'
import { claimApplication } from './visaApps'

export type Op = 'fill' | 'result'
export const TOKEN_MINUTES = 5
const encoder = new TextEncoder()

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function hmac(key: string, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', encoder.encode(`connector:${key}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, encoder.encode(data)))
}
function same(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]
  return d === 0
}

/** The connector's own signing key: from the environment if set, otherwise generated once and kept apart from the session key. */
export async function connectorKey(db: Db, configured?: string): Promise<string> {
  if (configured) return configured
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
  await db.run(`INSERT INTO app_secrets (key, value) VALUES ('connector_key', ?) ON CONFLICT (key) DO NOTHING`, fresh)
  return (await db.first<{ value: string }>(`SELECT value FROM app_secrets WHERE key = 'connector_key'`))!.value
}

async function sign(key: string, claims: { jti: string; app: string; op: Op; exp: number }): Promise<string> {
  const body = b64(encoder.encode(JSON.stringify(claims)))
  return `${body}.${b64(await hmac(key, body))}`
}

/** Claims the application for this staff member and issues its fill and result tokens. */
export async function startConnector(db: Db, key: string, staff: StaffMember, appId: string, now: Date): Promise<
  { ok: true; fill: string; result: string; expiresAt: string } | { ok: false; error: 'disabled' | 'forbidden' | 'not_found' | 'locked' | 'uncertain' | 'state' }
> {
  if (!(await featureState(db)).connector) return { ok: false, error: 'disabled' }
  if (!(await can(db, staff, 'visa.submit'))) return { ok: false, error: 'forbidden' }
  const claim = await claimApplication(db, appId, staff, now)
  if (!claim.ok) return claim
  const exp = now.getTime() + TOKEN_MINUTES * 60_000
  const expiresAt = new Date(exp).toISOString()
  const ids = { fill: crypto.randomUUID(), result: crypto.randomUUID() }
  await db.batch((['fill', 'result'] as const).map((op) => ({
    sql: 'INSERT INTO connector_tokens (jti, staff_id, application_id, op, expires_at) VALUES (?, ?, ?, ?, ?)', params: [ids[op], staff.id, appId, op, expiresAt],
  })))
  return { ok: true, fill: await sign(key, { jti: ids.fill, app: appId, op: 'fill', exp }), result: await sign(key, { jti: ids.result, app: appId, op: 'result', exp }), expiresAt }
}

/** Checks a token and spends it. Only one of two simultaneous uses gets through. */
export async function redeemToken(db: Db, key: string, token: string, op: Op, now: Date): Promise<
  { ok: true; applicationId: string; staff: StaffMember } | { ok: false; error: 'disabled' | 'invalid' | 'expired' | 'used' | 'revoked' | 'forbidden' | 'state' }
> {
  if (!(await featureState(db)).connector) return { ok: false, error: 'disabled' }
  const [body, sig] = String(token ?? '').split('.')
  if (!body || !sig) return { ok: false, error: 'invalid' }
  let claims: { jti: string; app: string; op: Op; exp: number }
  try {
    if (!same(unb64(sig), await hmac(key, body))) return { ok: false, error: 'invalid' }
    claims = JSON.parse(new TextDecoder().decode(unb64(body)))
  } catch { return { ok: false, error: 'invalid' } }
  if (claims.op !== op) return { ok: false, error: 'invalid' }
  if (claims.exp <= now.getTime()) return { ok: false, error: 'expired' }
  const row = await db.first<{ staff_id: string; application_id: string; op: Op; used_at: string | null; revoked_at: string | null }>(
    'SELECT staff_id, application_id, op, used_at, revoked_at FROM connector_tokens WHERE jti = ?', claims.jti)
  if (!row || row.application_id !== claims.app || row.op !== op) return { ok: false, error: 'invalid' }
  if (row.revoked_at) return { ok: false, error: 'revoked' }
  if (row.used_at) return { ok: false, error: 'used' }
  const staff = await db.first<StaffMember>('SELECT id, name, role, must_change FROM staff WHERE id = ? AND active = 1', row.staff_id)
  // An account waiting for a new password (a reset by the admin) is not trusted with a submission until it has one.
  if (!staff || staff.must_change || !(await can(db, staff, 'visa.submit'))) return { ok: false, error: 'forbidden' }
  const app = await db.first<{ status: string; lock_by: string | null }>('SELECT status, lock_by FROM visa_applications WHERE id = ?', row.application_id)
  // A result may still arrive after the claim ran out: it is recorded as evidence, never as a fresh submission.
  const late = op === 'result' && app?.status === 'uncertain'
  if (!app || (!late && (app.status !== 'submitting' || app.lock_by !== staff.id))) return { ok: false, error: 'state' }
  const { changes } = await db.run('UPDATE connector_tokens SET used_at = ? WHERE jti = ? AND used_at IS NULL AND revoked_at IS NULL', now.toISOString(), claims.jti)
  if (changes !== 1) return { ok: false, error: 'used' }
  return { ok: true, applicationId: row.application_id, staff }
}

/** Ends every token this staff member still holds: on signing out, deactivation or a change of rights. */
export async function revokeTokensFor(db: Db, staffId: string, now: Date): Promise<void> {
  await db.run('UPDATE connector_tokens SET revoked_at = ? WHERE staff_id = ? AND used_at IS NULL AND revoked_at IS NULL', now.toISOString(), staffId)
}

/** The fields a visa form asks for, and no more. */
export async function connectorPayload(db: Db, appId: string): Promise<{
  application: { id: string; idempotency_key: string; portal: string; reference: string | null }
  person: { name_en: string; passport_no: string; passport_expiry: string; birth_date: string; gender: string; nationality: string; nationality_iso3: string | null }
} | null> {
  const r = await db.first<{ id: string; idempotency_key: string; portal: string; reference: string | null; name_en: string; passport_no: string; passport_expiry: string; birth_date: string; gender: string; nationality: string }>(
    `SELECT a.id, a.idempotency_key, a.portal, a.reference, p.name_en, p.passport_no, p.passport_expiry, p.birth_date, p.gender, p.nationality
     FROM visa_applications a JOIN pilgrims p ON p.id = a.pilgrim_id WHERE a.id = ?`, appId)
  if (!r) return null
  return {
    application: { id: r.id, idempotency_key: r.idempotency_key, portal: r.portal, reference: r.reference },
    person: { name_en: r.name_en, passport_no: r.passport_no, passport_expiry: r.passport_expiry, birth_date: r.birth_date, gender: r.gender, nationality: r.nationality, nationality_iso3: iso3For(r.nationality) },
  }
}
