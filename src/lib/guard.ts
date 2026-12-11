import { hmac, sameText } from './auth'
import type { Db } from './db'

/** A person needs longer than this between opening the form and sending it; a script that posts straight away does not wait. */
const MIN_SECONDS = 3
const MAX_HOURS = 24
export type TokenCheck = 'ok' | 'missing' | 'too_fast' | 'stale' | 'bad'

/** A signed note of when the form was opened. It carries nothing about the visitor. */
export async function issueFormToken(key: string, now: Date): Promise<string> {
  const at = String(now.getTime())
  return `${at}.${await hmac(`form:${at}`, key)}`
}

export async function checkFormToken(token: string | undefined | null, key: string, now: Date): Promise<TokenCheck> {
  if (!token || typeof token !== 'string') return 'missing'
  const [at, signature, extra] = token.split('.')
  if (!/^\d{10,16}$/.test(at ?? '') || !signature || extra !== undefined) return 'bad'
  if (!sameText(await hmac(`form:${at}`, key), signature)) return 'bad'
  const age = now.getTime() - Number(at)
  if (age > MAX_HOURS * 3600_000) return 'stale'
  if (age < MIN_SECONDS * 1000) return 'too_fast'
  return 'ok'
}

export interface Limit { minutes: number; max: number }
/** Bookings one device may make: enough for a family or two, far too few for a flood. */
export const REGISTER_LIMITS: Limit[] = [{ minutes: 60, max: 5 }, { minutes: 24 * 60, max: 12 }]
/** Wrong sign-ins one device may make across all accounts, on top of each account's own lock. */
/** Wrong discount codes one device may try: five in a quarter hour. */
export const COUPON_LIMITS: Limit[] = [{ minutes: 15, max: 5 }, { minutes: 24 * 60, max: 30 }]
export const LOGIN_LIMITS: Limit[] = [{ minutes: 15, max: 20 }, { minutes: 24 * 60, max: 100 }]
/** Files one pilgrim may send for one kind of document: plenty for retakes, not a flood of stored copies. */
export const UPLOAD_LIMITS: Limit[] = [{ minutes: 60, max: 10 }, { minutes: 24 * 60, max: 30 }]
/** Wrong access codes one device may send with document uploads, across all bookings. */
export const DOCUMENT_CODE_LIMITS: Limit[] = [{ minutes: 15, max: 10 }, { minutes: 24 * 60, max: 40 }]

/**
 * Counts this attempt against the visitor and says whether it is within the limits.
 * Only allowed attempts are recorded, so hammering a closed door does not extend the wait.
 * With `record` false it only looks, for a caller that counts the attempt once it has succeeded.
 */
export async function rateLimit(db: Db, scope: string, visitor: string, key: string, now: Date, limits: Limit[], record = true): Promise<{ ok: true } | { ok: false; retryMinutes: number }> {
  const who = await hmac(`rate:${scope}:${visitor}`, key)
  const longest = Math.max(...limits.map((l) => l.minutes))
  const since = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
  await db.run('DELETE FROM rate_hits WHERE scope = ? AND at < ?', scope, since(longest))
  // Recording first and counting after means attempts sent at the same moment all see each other, so a burst
  // cannot slip through on one shared count. A refused attempt takes its own hit back out again.
  const at = now.toISOString()
  if (record) await db.run('INSERT INTO rate_hits (scope, who, at) VALUES (?, ?, ?)', scope, who, at)
  for (const limit of limits) {
    const used = await db.first<{ n: number; first: string | null }>('SELECT COUNT(*) AS n, MIN(at) AS first FROM rate_hits WHERE scope = ? AND who = ? AND at > ?', scope, who, since(limit.minutes))
    if (used!.n > limit.max - (record ? 0 : 1)) {
      if (record) await db.run('DELETE FROM rate_hits WHERE rowid = (SELECT rowid FROM rate_hits WHERE scope = ? AND who = ? AND at = ? LIMIT 1)', scope, who, at)
      const free = Date.parse(used!.first!) + limit.minutes * 60_000
      return { ok: false, retryMinutes: Math.max(1, Math.ceil((free - now.getTime()) / 60_000)) }
    }
  }
  return { ok: true }
}

/**
 * Takes back the hit rateLimit recorded for this attempt (same scope, visitor and moment), for a caller that counts
 * only some outcomes: it records every attempt up front, so a burst cannot slip past the count, then forgives
 * the ones that should not count.
 */
export async function forgiveHit(db: Db, scope: string, visitor: string, key: string, now: Date): Promise<void> {
  const who = await hmac(`rate:${scope}:${visitor}`, key)
  await db.run('DELETE FROM rate_hits WHERE rowid = (SELECT rowid FROM rate_hits WHERE scope = ? AND who = ? AND at = ? LIMIT 1)', scope, who, now.toISOString())
}
