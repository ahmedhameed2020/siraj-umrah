import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { can, permissionsOf, setPermissions } from '@/lib/permissions'
import { addStaff, createFirstAdmin, type StaffMember } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'

let db: Db
let admin: StaffMember, booking: StaffMember, supervisor: StaffMember

async function colleague(role: 'booking' | 'supervisor', email: string): Promise<StaffMember> {
  const r = await addStaff(db, { name: role, email, role, password: 'a-long-passphrase' }, admin.id)
  if (!r.ok) throw new Error('staff')
  return { id: r.id, name: role, role, must_change: 0 }
}

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  booking = await colleague('booking', 'b@example.com')
  supervisor = await colleague('supervisor', 's@example.com')
})

describe('visa permissions on top of the roles', () => {
  test('the owner holds every right; the roles start with what they already do', async () => {
    expect([...await permissionsOf(db, admin)].sort()).toEqual(['visa.manage', 'visa.prepare', 'visa.submit', 'visa.verify', 'visa.view'])
    expect([...await permissionsOf(db, booking)].sort()).toEqual(['visa.prepare', 'visa.view'])
    expect([...await permissionsOf(db, supervisor)]).toEqual(['visa.view'])
  })

  test('the owner grants a visa clerk submitting and verifying, and each brings what it needs', async () => {
    expect(await setPermissions(db, supervisor.id, ['visa.submit', 'visa.verify'], admin)).toEqual({ ok: true })
    expect([...await permissionsOf(db, supervisor)].sort()).toEqual(['visa.prepare', 'visa.submit', 'visa.verify', 'visa.view'])
    expect(await can(db, supervisor, 'visa.manage')).toBe(false)
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'staff.permissions'`)).toEqual({ n: 1 })
  })

  test('granting replaces the earlier set', async () => {
    await setPermissions(db, booking.id, ['visa.submit'], admin)
    await setPermissions(db, booking.id, [], admin)
    expect(await can(db, booking, 'visa.submit')).toBe(false)
  })

  test('only the owner grants, unknown rights are refused, and an admin needs no rows', async () => {
    expect(await setPermissions(db, supervisor.id, ['visa.submit'], booking)).toEqual({ ok: false, error: 'forbidden' })
    expect(await setPermissions(db, supervisor.id, ['money.all' as 'visa.view'], admin)).toEqual({ ok: false, error: 'invalid' })
    expect(await setPermissions(db, admin.id, ['visa.view'], admin)).toEqual({ ok: false, error: 'invalid' })
    expect(await setPermissions(db, 'nobody', ['visa.view'], admin)).toEqual({ ok: false, error: 'not_found' })
  })

  test('a deactivated colleague holds nothing', async () => {
    await setPermissions(db, supervisor.id, ['visa.submit'], admin)
    await db.run('UPDATE staff SET active = 0 WHERE id = ?', supervisor.id)
    expect([...await permissionsOf(db, supervisor)]).toEqual([])
  })
})
