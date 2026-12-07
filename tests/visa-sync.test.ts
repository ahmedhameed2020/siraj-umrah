import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { applySync, planSync } from '@/lib/visaSync'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
let db: Db
let admin: { id: string; name: string; role: 'admin'; must_change: number }
let pid: string
let passport: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  pid = r.pilgrims[0].id
  passport = (await db.first<{ passport_no: string }>('SELECT passport_no FROM pilgrims WHERE id = ?', pid))!.passport_no
})

const app = (over: Record<string, unknown> = {}) => ({ applicationNumber: 'A-100', passportNumber: passport.toLowerCase(), applicationStatus: 'ApplicationisUnderProcessingIn', isPaid: true, ...over })

describe('reading the portal’s lists against the platform', () => {
  test('a paid application on the portal is proposed as submitted, with its number', async () => {
    const plan = await planSync(db, { applications: [app()], visas: [] })
    expect(plan).toEqual([expect.objectContaining({ pilgrim_id: pid, action: 'submitted', reference: 'A-100' })])
  })
  test('an unpaid one is shown but not proposed, and an unknown passport is ignored', async () => {
    const plan = await planSync(db, { applications: [app({ isPaid: false, applicationStatus: 'NewApplication' }), app({ passportNumber: 'ZZ0000000' })], visas: [] })
    expect(plan).toEqual([expect.objectContaining({ pilgrim_id: pid, action: 'unpaid', reference: 'A-100' })])
  })
  test('an issued visa is proposed with its number and print link; a rejection is proposed after submission', async () => {
    await applySync(db, admin, [{ pilgrim_id: pid, action: 'submitted', reference: 'A-100' }], NOW)
    expect(await planSync(db, { applications: [app()], visas: [] })).toEqual([])
    const issued = await planSync(db, { applications: [app()], visas: [{ visaNumber: '6012345678', passportNumber: passport, printUrl: 'https://ksavisa.sa/print/1' }] })
    expect(issued).toEqual([expect.objectContaining({ action: 'issued', visa_no: '6012345678', print_url: 'https://ksavisa.sa/print/1' })])
    const rejected = await planSync(db, { applications: [app({ applicationStatus: 'RejectApplication' })], visas: [] })
    expect(rejected).toEqual([expect.objectContaining({ action: 'rejected' })])
  })
})

describe('applying what staff approved', () => {
  test('submitted keeps the portal number; issued records the visa; each is done once', async () => {
    expect(await applySync(db, admin, [{ pilgrim_id: pid, action: 'submitted', reference: 'A-100' }], NOW)).toEqual([{ pilgrim_id: pid, action: 'submitted', ok: true }])
    const a1 = await db.first<{ status: string; reference: string }>('SELECT status, reference FROM visa_applications WHERE pilgrim_id = ?', pid)
    expect(a1).toEqual({ status: 'submitted', reference: 'A-100' })
    expect(await applySync(db, admin, [{ pilgrim_id: pid, action: 'issued', visa_no: '6012345678' }], NOW)).toEqual([{ pilgrim_id: pid, action: 'issued', ok: true }])
    expect((await db.first<{ visa_status: string }>('SELECT visa_status FROM pilgrims WHERE id = ?', pid))?.visa_status).toBe('issued')
    expect(await planSync(db, { applications: [app()], visas: [{ visaNumber: '6012345678', passportNumber: passport }] })).toEqual([])
  })
  test('anything else is refused item by item', async () => {
    const r = await applySync(db, admin, [{ pilgrim_id: pid, action: 'issued', visa_no: 'x' }, { pilgrim_id: 'nope', action: 'submitted' }, { pilgrim_id: pid, action: 'unpaid' as never }], NOW)
    expect(r.map((x) => x.ok)).toEqual([false, false, false])
  })
})
