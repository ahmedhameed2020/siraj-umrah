import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { addStaff, changePassword, createFirstAdmin, listStaff, resetStaffPassword, setStaffActive, setStaffRole, staffLogin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'

const NOW = new Date('2026-12-01T10:00:00Z')
let db: Db
let owner: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const first = await createFirstAdmin(db, { name: 'أحمد', email: 'dev@example.com', password: 'a-long-passphrase' })
  if (!first.ok) throw new Error('setup')
  owner = first.id
})

const colleague = (overrides = {}) => ({ name: 'خالد', email: 'Khaled@Example.com', role: 'booking' as const, password: 'temporary-pass-1', ...overrides })
async function add(overrides = {}) {
  const r = await addStaff(db, colleague(overrides), owner)
  if (!r.ok) throw new Error(r.error)
  return r.id
}

describe('addStaff', () => {
  test('adds a colleague who can sign in and must then choose a new password', async () => {
    const id = await add()
    expect(await staffLogin(db, 'khaled@example.com', 'temporary-pass-1', NOW)).toMatchObject({ ok: true, staff: { id, role: 'booking', must_change: 1 } })
    expect(await db.first("SELECT staff_id, entity_id FROM audit_log WHERE action = 'staff.added'")).toEqual({ staff_id: owner, entity_id: id })
  })
  test('the same email twice is refused', async () => {
    await add()
    expect(await addStaff(db, colleague({ name: 'آخر' }), owner)).toEqual({ ok: false, error: 'email_taken' })
  })
  test('an unknown role, a bad email or a short password is invalid', async () => {
    const r = await addStaff(db, { name: 'خالد', email: 'x', role: 'boss' as never, password: 'short' }, owner)
    expect(r).toMatchObject({ ok: false, error: 'invalid' })
    if (!r.ok && r.error === 'invalid') expect(Object.keys(r.fields).sort()).toEqual(['email', 'password', 'role'])
  })
})

describe('changePassword', () => {
  test('replaces the password and clears the must-change flag', async () => {
    const id = await add()
    expect(await changePassword(db, id, 'temporary-pass-1', 'my-own-secret-22')).toEqual({ ok: true })
    expect(await staffLogin(db, 'khaled@example.com', 'my-own-secret-22', NOW)).toMatchObject({ ok: true, staff: { must_change: 0 } })
    expect(await staffLogin(db, 'khaled@example.com', 'temporary-pass-1', NOW)).toMatchObject({ ok: false })
  })
  test('needs the current password, a long enough new one, and a different one', async () => {
    const id = await add()
    expect(await changePassword(db, id, 'wrong', 'my-own-secret-22')).toEqual({ ok: false, error: 'wrong' })
    expect(await changePassword(db, id, 'temporary-pass-1', 'short')).toEqual({ ok: false, error: 'invalid' })
    expect(await changePassword(db, id, 'temporary-pass-1', 'temporary-pass-1')).toEqual({ ok: false, error: 'invalid' })
  })
})

describe('setStaffActive and setStaffRole', () => {
  test('a deactivated colleague cannot sign in, and can be brought back', async () => {
    const id = await add()
    expect(await setStaffActive(db, id, false, owner)).toEqual({ ok: true })
    expect(await staffLogin(db, 'khaled@example.com', 'temporary-pass-1', NOW)).toMatchObject({ ok: false })
    expect(await setStaffActive(db, id, true, owner)).toEqual({ ok: true })
    expect(await staffLogin(db, 'khaled@example.com', 'temporary-pass-1', NOW)).toMatchObject({ ok: true })
  })
  test('nobody can deactivate or demote themselves', async () => {
    expect(await setStaffActive(db, owner, false, owner)).toEqual({ ok: false, error: 'self' })
    expect(await setStaffRole(db, owner, 'booking', owner)).toEqual({ ok: false, error: 'self' })
  })
  test('the last active admin cannot be deactivated or demoted by another admin', async () => {
    const second = await add({ email: 'second@example.com', role: 'admin' })
    expect(await setStaffActive(db, owner, false, second)).toEqual({ ok: true })
    expect(await setStaffRole(db, second, 'booking', owner)).toEqual({ ok: false, error: 'last_admin' })
  })
  test('a role can be changed', async () => {
    const id = await add()
    expect(await setStaffRole(db, id, 'supervisor', owner)).toEqual({ ok: true })
    expect((await listStaff(db)).find((s) => s.id === id)).toMatchObject({ role: 'supervisor', active: 1 })
  })
})

describe('resetStaffPassword', () => {
  test('sets a new temporary password, unlocks the account and forces a change', async () => {
    const id = await add()
    await changePassword(db, id, 'temporary-pass-1', 'my-own-secret-22')
    for (let i = 0; i < 5; i++) await staffLogin(db, 'khaled@example.com', 'nope', NOW)
    expect(await resetStaffPassword(db, id, 'fresh-temporary-9', owner)).toEqual({ ok: true })
    expect(await staffLogin(db, 'khaled@example.com', 'fresh-temporary-9', NOW)).toMatchObject({ ok: true, staff: { must_change: 1 } })
  })
})
