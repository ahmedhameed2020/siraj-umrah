import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { REGISTER_LIMITS, checkFormToken, issueFormToken, rateLimit } from '@/lib/guard'
import { migratedD1 } from './helpers/d1'

const KEY = 'test-key'
const T0 = new Date('2026-12-01T10:00:00Z')
const later = (seconds: number) => new Date(T0.getTime() + seconds * 1000)
let db: Db
beforeEach(async () => { db = createDb(await migratedD1()) })

describe('form token', () => {
  test('a form opened a moment ago by a person is accepted', async () => {
    const token = await issueFormToken(KEY, T0)
    expect(await checkFormToken(token, KEY, later(40))).toBe('ok')
  })
  test('a form sent the instant it was fetched, or with no token, is refused', async () => {
    const token = await issueFormToken(KEY, T0)
    expect(await checkFormToken(token, KEY, later(1))).toBe('too_fast')
    expect(await checkFormToken(undefined, KEY, T0)).toBe('missing')
    expect(await checkFormToken('', KEY, T0)).toBe('missing')
  })
  test('a forged, altered or very old token is refused', async () => {
    const token = await issueFormToken(KEY, T0)
    expect(await checkFormToken(token, 'another-key', later(40))).toBe('bad')
    expect(await checkFormToken(token.replace(/^\d+/, String(T0.getTime() - 60_000)), KEY, later(40))).toBe('bad')
    expect(await checkFormToken('nonsense', KEY, later(40))).toBe('bad')
    expect(await checkFormToken(token, KEY, later(25 * 3600))).toBe('stale')
  })
})

describe('rateLimit', () => {
  test('one visitor gets a few registrations an hour and no more', async () => {
    for (let i = 0; i < 5; i++) expect(await rateLimit(db, 'register', '1.2.3.4', KEY, later(i * 60), REGISTER_LIMITS)).toEqual({ ok: true })
    expect(await rateLimit(db, 'register', '1.2.3.4', KEY, later(600), REGISTER_LIMITS)).toMatchObject({ ok: false })
    // another visitor is not affected, and the first may return once the hour has passed
    expect(await rateLimit(db, 'register', '5.6.7.8', KEY, later(600), REGISTER_LIMITS)).toEqual({ ok: true })
    expect(await rateLimit(db, 'register', '1.2.3.4', KEY, later(3700), REGISTER_LIMITS)).toEqual({ ok: true })
  })
  test('a refused attempt is not counted, and the address itself is never stored', async () => {
    for (let i = 0; i < 5; i++) await rateLimit(db, 'register', '1.2.3.4', KEY, T0, REGISTER_LIMITS)
    for (let i = 0; i < 10; i++) await rateLimit(db, 'register', '1.2.3.4', KEY, later(30), REGISTER_LIMITS)
    const rows = await db.all<{ who: string }>('SELECT who FROM rate_hits')
    expect(rows).toHaveLength(5)
    expect(rows.every((r) => !r.who.includes('1.2.3.4') && r.who.length >= 32)).toBe(true)
  })
  test('looking without recording leaves the count alone', async () => {
    for (let i = 0; i < 9; i++) expect(await rateLimit(db, 'register', '1.2.3.4', KEY, T0, REGISTER_LIMITS, false)).toEqual({ ok: true })
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM rate_hits'))!.n).toBe(0)
  })
  test('there is a daily ceiling too, and old records are cleared', async () => {
    let ok = 0
    for (let i = 0; i < 20; i++) if ((await rateLimit(db, 'register', '1.2.3.4', KEY, later(i * 3700), REGISTER_LIMITS)).ok) ok++
    expect(ok).toBe(12)
    expect(await rateLimit(db, 'register', '1.2.3.4', KEY, later(3 * 86_400), REGISTER_LIMITS)).toEqual({ ok: true })
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM rate_hits'))!.n).toBe(1)
  })
})
