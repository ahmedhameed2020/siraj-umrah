export type Role = 'admin' | 'booking' | 'supervisor'

export interface SessionPayload {
  kind: 'pilgrim' | 'staff'
  id: string
  role?: Role
  /** Fingerprint of the secret the session was opened with; see sessionStamp. */
  v?: string
  /** Pilgrim sessions: which traveller on the booking signed in on this phone (absent on older cookies). */
  pid?: string
  /** Pilgrim sessions: a keyed fingerprint of the ID or passport number typed at sign-in (absent on older cookies). */
  f?: string
  /** Pilgrim sessions: a keyed fingerprint of the mobile number typed at sign-in (absent on older cookies). */
  m?: string
  /** Pilgrim sessions opened by registering: the mobile fingerprint `m` came from the form, not from a sign-in, so it proves nothing. */
  typed?: 1
  /** Expiry as milliseconds since the epoch. */
  exp: number
}

export const PILGRIM_SESSION_DAYS = 90
export const STAFF_SESSION_HOURS = 12
export const MAX_FAILED_LOGINS = 5
export const LOCK_MINUTES = 15

const PBKDF2_ITERATIONS = 100_000
const encoder = new TextEncoder()

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

/** Six digits, each drawn without modulo bias. */
export function newAccessCode(): string {
  let code = ''
  const buf = new Uint8Array(1)
  while (code.length < 6) {
    crypto.getRandomValues(buf)
    if (buf[0] < 250) code += String(buf[0] % 10)
  }
  return code
}

async function pbkdf2(secret: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  )
  return toBase64Url(new Uint8Array(bits))
}

export async function hashSecret(secret: string, salt?: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = salt ? fromBase64Url(salt) : crypto.getRandomValues(new Uint8Array(16))
  return { hash: await pbkdf2(secret, saltBytes), salt: toBase64Url(saltBytes) }
}

export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function verifySecret(secret: string, hash: string, salt: string): Promise<boolean> {
  const candidate = await hashSecret(secret, salt)
  return sameText(candidate.hash, hash)
}

export async function hmac(text: string, key: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(text))
  return toBase64Url(new Uint8Array(signature))
}

export async function signSession(payload: SessionPayload, key: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)))
  return `${body}.${await hmac(body, key)}`
}

/** Returns null for a tampered, malformed or expired token. */
export async function readSession(token: string, key: string, now: number = Date.now()): Promise<SessionPayload | null> {
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined) return null
  if (!sameText(await hmac(body, key), signature)) return null
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as SessionPayload
    if (typeof payload.exp !== 'number' || payload.exp < now) return null
    return payload
  } catch {
    return null
  }
}
