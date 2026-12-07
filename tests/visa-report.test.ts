import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, type StaffMember } from '@/lib/staff'
import { prepareApplications, recordDecision, recordSubmission } from '@/lib/visaApps'
import { assignBatch, batchSheet, batchesOf, visaStats } from '@/lib/visaReport'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-06T08:00:00Z')
const days = (d: number) => new Date(NOW.getTime() + d * 86_400_000)
let db: Db
let admin: StaffMember
let ids: string[] = []

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  await db.run(`INSERT INTO staff (id, email, name, role, pass_hash, pass_salt) VALUES ('s2', 's2@example.com', 'موظف التأشيرات', 'booking', 'h', 'salt-salt-salt')`)
  const r = await createBooking(db, registration({ companions: [
    person({ name_ar: 'سارة علي', name_en: 'Sara Ali', relation: 'زوجة', gender: 'female', passport_no: 'B7654321', qid: '29081800456', phone: undefined }),
    person({ name_ar: 'علي سالم', name_en: 'Ali Salem', relation: 'ابن', passport_no: 'C7654322', qid: '29081800457', phone: undefined }),
  ] }), NOW)
  if (!r.ok) throw new Error('booking')
  const pilgrims = r.pilgrims.map((p) => p.id)
  for (const p of pilgrims) for (const kind of ['passport', 'residence', 'photo']) {
    await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, crypto.randomUUID(), p, kind)
  }
  const prep = await prepareApplications(db, TRIP_ID, pilgrims, admin, { batchName: 'دفعة الأحد' }, NOW)
  if (!prep.ok) throw new Error(prep.error)
  ids = prep.created
  for (const id of ids) await recordSubmission(db, id, { outcome: 'submitted', reference: `R-${id.slice(0, 4)}` }, admin, 'manual', NOW)
  await recordDecision(db, ids[0], { result: 'issued', visa_no: '6011229047' }, admin, 'manual', days(2))
  await recordDecision(db, ids[1], { result: 'issued', visa_no: '6011229048' }, admin, 'manual', days(4))
  await recordDecision(db, ids[2], { result: 'rejected', category: 'documents' }, admin, 'manual', days(1))
})

describe('visa figures for a trip', () => {
  test('acceptance rate, average days from submission to issue, and the reasons for refusal', async () => {
    const apps = await db.all<{ status: string; submitted_at: string | null; issued_at: string | null; error_category: string | null }>('SELECT status, submitted_at, issued_at, error_category FROM visa_applications')
    expect(visaStats(apps)).toEqual({ submitted: 3, issued: 2, rejected: 1, waiting: 0, rate: 67, avgDays: 3, reasons: [{ category: 'documents', count: 1 }] })
  })
  test('with nothing decided yet there is no rate and no average', () => {
    expect(visaStats([{ status: 'submitted', submitted_at: NOW.toISOString(), issued_at: null, error_category: null }]))
      .toEqual({ submitted: 1, issued: 0, rejected: 0, waiting: 1, rate: null, avgDays: null, reasons: [] })
  })
})

describe('batches', () => {
  test('lists each batch with its counts and who it is assigned to, and assigns it to a staff member', async () => {
    const [b] = await batchesOf(db, TRIP_ID)
    expect(b).toMatchObject({ name: 'دفعة الأحد', total: 3, issued: 2, rejected: 1, open: 0, assignee_id: admin.id })
    expect(await assignBatch(db, b.id, 's2', admin, NOW)).toEqual({ ok: true })
    expect((await batchesOf(db, TRIP_ID))[0]).toMatchObject({ assignee_id: 's2', assignee_name: 'موظف التأشيرات' })
    const audit = await db.first<{ action: string }>("SELECT action FROM audit_log WHERE action = 'visa.assign'")
    expect(audit).toBeTruthy()
    expect(await assignBatch(db, b.id, null, admin, NOW)).toEqual({ ok: true })
    expect((await batchesOf(db, TRIP_ID))[0].assignee_id).toBeNull()
  })
  test('refuses an unknown batch or staff member', async () => {
    const [b] = await batchesOf(db, TRIP_ID)
    expect(await assignBatch(db, 'nope', 's2', admin, NOW)).toEqual({ ok: false, error: 'not_found' })
    expect(await assignBatch(db, b.id, 'nobody', admin, NOW)).toEqual({ ok: false, error: 'invalid' })
  })
  test('the batch sheet lists each pilgrim with passport details for the portal or for paper', async () => {
    const [b] = await batchesOf(db, TRIP_ID)
    const rows = await batchSheet(db, TRIP_ID, b.id)
    expect(rows).toHaveLength(3)
    expect(rows[1]).toMatchObject({ 'الاسم': 'سارة علي', 'الاسم بالإنجليزية': 'SARA ALI', 'رقم الجواز': 'B7654321', 'الحالة': 'صدرت', 'رقم التأشيرة': '6011229048' })
    expect(Object.keys(rows[0])).toEqual(['م', 'الاسم', 'الاسم بالإنجليزية', 'رقم الجواز', 'انتهاء الجواز', 'الجنسية', 'الجنس', 'تاريخ الميلاد', 'الحجز', 'المرجع', 'الحالة', 'رقم التأشيرة'])
  })
})
