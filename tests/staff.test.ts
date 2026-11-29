import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createFirstAdmin, hasStaff, sessionKey, staffLogin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'

const NOW = new Date('2026-12-01T10:00:00Z')
const ADMIN = { name: 'أحمد', email: 'Owner@Example.com ', password: 'a-long-passphrase' }
let db: Db
beforeEach(async () => { db = createDb(await migratedD1()) })

describe('createFirstAdmin', () => {
  test('creates the first admin and stores only a hash of the password', async () => {
    expect(await hasStaff(db)).toBe(false)
    expect(await createFirstAdmin(db, ADMIN)).toMatchObject({ ok: true })
    const row = await db.first<{ email: string; role: string; pass_hash: string }>('SELECT email, role, pass_hash FROM staff')
    expect(row).toMatchObject({ email: 'owner@example.com', role: 'admin' })
    expect(row!.pass_hash).not.toContain('a-long-passphrase')
  })
  test('refuses once any staff member exists', async () => {
    await createFirstAdmin(db, ADMIN)
    expect(await createFirstAdmin(db, { ...ADMIN, email: 'other@example.com' })).toEqual({ ok: false, error: 'exists' })
    expect(await db.first('SELECT COUNT(*) AS n FROM staff')).toEqual({ n: 1 })
  })
  test('a short password or a bad email is invalid', async () => {
    const result = await createFirstAdmin(db, { name: 'أحمد', email: 'not-an-email', password: 'short' })
    expect(result).toMatchObject({ ok: false, error: 'invalid' })
    if (!result.ok && result.error === 'invalid') expect(Object.keys(result.fields).sort()).toEqual(['email', 'password'])
  })
})

describe('staffLogin', () => {
  beforeEach(async () => { await createFirstAdmin(db, ADMIN) })
  test('the right email and password log in, whatever the letter case of the email', async () => {
    expect(await staffLogin(db, 'OWNER@example.com', 'a-long-passphrase', NOW)).toMatchObject({ ok: true, staff: { name: 'أحمد', role: 'admin' } })
  })
  test('a wrong password and an unknown email give the same answer', async () => {
    expect(await staffLogin(db, 'owner@example.com', 'wrong', NOW)).toEqual({ ok: false, error: 'wrong' })
    expect(await staffLogin(db, 'nobody@example.com', 'wrong', NOW)).toEqual({ ok: false, error: 'wrong' })
  })
  test('five wrong passwords lock the account for fifteen minutes, even for the right password', async () => {
    for (let i = 0; i < 5; i++) await staffLogin(db, 'owner@example.com', 'wrong', NOW)
    expect(await staffLogin(db, 'owner@example.com', 'a-long-passphrase', NOW)).toEqual({ ok: false, error: 'locked' })
    const later = new Date(NOW.getTime() + 16 * 60_000)
    expect(await staffLogin(db, 'owner@example.com', 'a-long-passphrase', later)).toMatchObject({ ok: true })
  })
  test('a deactivated account cannot log in', async () => {
    await db.run('UPDATE staff SET active = 0')
    expect(await staffLogin(db, 'owner@example.com', 'a-long-passphrase', NOW)).toEqual({ ok: false, error: 'wrong' })
  })
})

describe('sessionKey', () => {
  test('is generated once and then stays the same', async () => {
    const first = await sessionKey(db)
    expect(first.length).toBeGreaterThanOrEqual(40)
    expect(await sessionKey(db)).toBe(first)
  })
  test('a configured secret wins', async () => {
    expect(await sessionKey(db, 'from-env')).toBe('from-env')
  })
})
