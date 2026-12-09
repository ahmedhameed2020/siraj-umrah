import { beforeEach, describe, expect, test } from 'vitest'
import { addNote } from '@/lib/activity'
import { recordPayment } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { permissionsOf } from '@/lib/permissions'
import { createBooking } from '@/lib/registration'
import {
  addStaff, createFirstAdmin, getStaffMember, isLocked, listStaff, saveAccess, staffActivity, staffLogin, unlockStaff,
  updateStaffDetails, type StaffMember,
} from '@/lib/staff'
import { sinceLabel } from '@/lib/format'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-09T08:00:00Z')
const PASS = 'a-long-passphrase'
let db: Db
let admin: StaffMember
let clerkId: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: PASS })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  const c = await addStaff(db, { name: 'خالد', email: 'k@example.com', phone: '55512345', role: 'booking', password: PASS }, admin.id)
  if (!c.ok) throw new Error('clerk')
  clerkId = c.id
})

describe('adding a colleague', () => {
  test('keeps an optional phone in +974 form and rejects one too short to dial', async () => {
    expect((await getStaffMember(db, clerkId))!.phone).toBe('+97455512345')
    const short = await addStaff(db, { name: 'س', email: 's@example.com', phone: '123', role: 'supervisor', password: PASS }, admin.id)
    expect(short).toMatchObject({ ok: false, error: 'invalid', fields: { phone: expect.any(String) } })
    const none = await addStaff(db, { name: 'س', email: 's@example.com', role: 'supervisor', password: PASS }, admin.id)
    expect(none.ok).toBe(true)
  })
})

describe('editing details', () => {
  test('saves name, email and phone and logs which fields changed', async () => {
    expect(await updateStaffDetails(db, clerkId, { name: ' خالد يوسف ', email: 'KY@Example.com', phone: '' }, admin.id)).toEqual({ ok: true })
    const s = (await getStaffMember(db, clerkId))!
    expect([s.name, s.email, s.phone]).toEqual(['خالد يوسف', 'ky@example.com', null])
    const log = await db.first<{ detail: string }>(`SELECT detail FROM audit_log WHERE action = 'staff.details'`)
    expect(JSON.parse(log!.detail).fields).toEqual(['name', 'email', 'phone'])
  })

  test('refuses an email another account uses, a bad email, an empty name and your own account', async () => {
    expect(await updateStaffDetails(db, clerkId, { name: 'خالد', email: 'owner@example.com' }, admin.id)).toEqual({ ok: false, error: 'email_taken' })
    expect(await updateStaffDetails(db, clerkId, { name: 'خالد', email: 'nope' }, admin.id)).toEqual({ ok: false, error: 'email' })
    expect(await updateStaffDetails(db, clerkId, { name: ' ', email: 'k@example.com' }, admin.id)).toEqual({ ok: false, error: 'name' })
    expect(await updateStaffDetails(db, admin.id, { name: 'x', email: 'owner@example.com' }, admin.id)).toEqual({ ok: false, error: 'self' })
  })

  test('saving without a change writes nothing to the log', async () => {
    await updateStaffDetails(db, clerkId, { name: 'خالد', email: 'k@example.com', phone: '+974 5551 2345' }, admin.id)
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'staff.details'`)).toEqual({ n: 0 })
  })
})

describe('signing in, lock and unlock', () => {
  test('a successful sign-in records when', async () => {
    expect((await getStaffMember(db, clerkId))!.last_login_at).toBeNull()
    await staffLogin(db, 'k@example.com', PASS, NOW)
    expect((await getStaffMember(db, clerkId))!.last_login_at).toBe(NOW.toISOString())
  })

  test('the admin sees a locked account and can lift the lock', async () => {
    for (let i = 0; i < 5; i++) await staffLogin(db, 'k@example.com', 'wrong-password', NOW)
    expect(isLocked((await getStaffMember(db, clerkId))!, NOW)).toBe(true)
    expect(await unlockStaff(db, clerkId, admin.id)).toEqual({ ok: true })
    expect(isLocked((await getStaffMember(db, clerkId))!, NOW)).toBe(false)
    expect((await staffLogin(db, 'k@example.com', PASS, NOW)).ok).toBe(true)
    expect(await unlockStaff(db, admin.id, admin.id)).toEqual({ ok: false, error: 'self' })
  })

  test('the list carries what the cards show', async () => {
    const row = (await listStaff(db)).find((s) => s.id === clerkId)!
    expect(Object.keys(row)).toEqual(expect.arrayContaining(['phone', 'last_login_at', 'locked_until']))
  })
})

describe('role and visa rights in one save', () => {
  test('stores only the rights beyond the role, and a role change keeps its guards', async () => {
    expect(await saveAccess(db, clerkId, 'booking', ['visa.view', 'visa.prepare', 'visa.submit'], admin)).toEqual({ ok: true })
    expect((await db.all(`SELECT perm FROM staff_permissions WHERE staff_id = ?`, clerkId))).toEqual([{ perm: 'visa.submit' }])
    expect(await saveAccess(db, clerkId, 'supervisor', ['visa.verify'], admin)).toEqual({ ok: true })
    expect([...await permissionsOf(db, { id: clerkId })].sort()).toEqual(['visa.verify', 'visa.view'])
    expect(await saveAccess(db, admin.id, 'booking', [], admin)).toEqual({ ok: false, error: 'self' })
  })

  test('the last admin cannot be moved down, and a new admin carries no extras', async () => {
    const other = await addStaff(db, { name: 'م٢', email: 'm2@example.com', role: 'admin', password: PASS }, admin.id)
    if (!other.ok) throw new Error('admin 2')
    await db.run('UPDATE staff SET active = 0 WHERE id = ?', admin.id)
    expect(await saveAccess(db, other.id, 'booking', [], admin)).toEqual({ ok: false, error: 'last_admin' })
    await db.run('UPDATE staff SET active = 1 WHERE id = ?', admin.id)
    await saveAccess(db, clerkId, 'booking', ['visa.submit'], admin)
    expect(await saveAccess(db, clerkId, 'admin', ['visa.submit'], admin)).toEqual({ ok: true })
    expect(await db.all(`SELECT perm FROM staff_permissions WHERE staff_id = ?`, clerkId)).toEqual([])
  })
})

describe('activity', () => {
  test('lists what the colleague did and what was done to the account, never an amount', async () => {
    const b = await createBooking(db, registration({ lead: person({ passport_no: passportNo(1) }) }), NOW)
    if (!b.ok) throw new Error('booking')
    await db.run(`UPDATE bookings SET amount = 2500 WHERE id = ?`, b.bookingId)
    await recordPayment(db, b.bookingId, 1234, 'cash', clerkId, NOW)
    await addNote(db, b.bookingId, 'اتصل غدًا', clerkId)
    await unlockStaff(db, clerkId, admin.id)
    const entries = await staffActivity(db, clerkId)
    const text = entries.map((e) => e.text).join(' | ')
    expect(text).toContain('سجّل دفعة')
    expect(text).toContain(b.number)
    expect(text).toContain('فُكّ قفل الدخول')
    expect(text).not.toMatch(/1234|1,234|2500|2,500|ريال/)
    expect(text).not.toContain('اتصل غدًا')
    expect(entries.find((e) => e.text === 'فُكّ قفل الدخول')!.by).toBe('المدير')
  })

  test('the admin\'s own actions on other accounts do not leak into this colleague\'s log', async () => {
    const s = await addStaff(db, { name: 'س', email: 's@example.com', role: 'supervisor', password: PASS }, admin.id)
    if (!s.ok) throw new Error('sup')
    const texts = (await staffActivity(db, clerkId)).map((e) => e.text)
    expect(texts).toEqual(['أُنشئ الحساب'])
  })
})

describe('sinceLabel', () => {
  test('reads naturally', () => {
    expect(sinceLabel(null, NOW)).toBe('لم يدخل بعد')
    expect(sinceLabel(new Date(NOW.getTime() - 2 * 3600_000).toISOString(), NOW)).toBe('منذ ساعتين')
    expect(sinceLabel(new Date(NOW.getTime() - 26 * 3600_000).toISOString(), NOW)).toBe('أمس')
    expect(sinceLabel(new Date(NOW.getTime() - 5 * 86_400_000).toISOString(), NOW)).toBe('منذ 5 أيام')
  })
})
