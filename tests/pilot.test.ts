import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { logPilot, pilotReport } from '@/lib/pilot'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, type StaffMember } from '@/lib/staff'
import { claimApplication, prepareApplications, recordSubmission } from '@/lib/visaApps'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-06T08:00:00Z')
const at = (min: number) => new Date(NOW.getTime() + min * 60_000)
let db: Db
let admin: StaffMember

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
})

describe('pilot measurements', () => {
  test('only known kinds are kept, and long numbers are scrubbed from notes', async () => {
    expect(await logPilot(db, admin.id, { kind: 'note', label: 'الجواز A12345678 للحاج رقمه 55501234 لم يُقرأ' }, NOW)).toEqual({ ok: true })
    expect(await logPilot(db, admin.id, { kind: 'whatever' }, NOW)).toEqual({ ok: false, error: 'invalid' })
    const note = await db.first<{ label: string }>(`SELECT label FROM pilot_events WHERE kind = 'note'`)
    expect(note!.label).not.toMatch(/\d{5,}|A1234/)
  })

  test('the report adds up reading, corrections, errors and preparation time, with no names', async () => {
    await logPilot(db, admin.id, { kind: 'ocr.read', count: 10, ms: 40_000 }, NOW)
    await logPilot(db, admin.id, { kind: 'ocr.ok', count: 8 }, NOW)
    await logPilot(db, admin.id, { kind: 'ocr.correction', count: 3 }, NOW)
    await logPilot(db, admin.id, { kind: 'outside', label: 'دفع رسوم التأشيرة' }, NOW)
    const r = await createBooking(db, registration(), NOW)
    if (!r.ok) throw new Error('booking')
    for (const kind of ['passport', 'residence', 'photo']) await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, crypto.randomUUID(), r.pilgrims[0].id, kind)
    const p = await prepareApplications(db, TRIP_ID, [r.pilgrims[0].id], admin, { batchName: 'الفوج الأول' }, NOW)
    if (!p.ok) throw new Error('prepare')
    await claimApplication(db, p.created[0], admin, at(2))
    await recordSubmission(db, p.created[0], { outcome: 'failed', category: 'otp' }, admin, 'connector', at(3))
    await claimApplication(db, p.created[0], admin, at(4))
    await recordSubmission(db, p.created[0], { outcome: 'submitted', reference: 'R1' }, admin, 'connector', at(6))

    const rep = await pilotReport(db, { from: '2026-12-01', to: '2026-12-31' })
    expect(rep.ocr).toEqual({ read: 10, ok: 8, rate: 0.8, corrections: 3, avgMsPerPassport: 4000, reviewSecondsPerPassport: 0 })
    expect(rep.errors).toEqual([{ category: 'otp', count: 1 }])
    expect(rep.perPilgrim).toMatchObject({ count: 1, medianMinutes: 6 })
    expect(rep.batches).toEqual([{ name: 'الفوج الأول', pilgrims: 1, submitted: 1, minutes: 6 }])
    expect(rep.outside).toEqual([{ label: 'دفع رسوم التأشيرة', count: 1 }])
    expect(JSON.stringify(rep)).not.toMatch(/محمد|A12345678/)
  })
})

describe('what the pilot adds up to', () => {
  test('reasons a passport was not read, issues, review time, and time saved against the office estimate', async () => {
    await logPilot(db, admin.id, { kind: 'ocr.read', count: 20, ms: 60_000 }, NOW)
    await logPilot(db, admin.id, { kind: 'ocr.fail', count: 2, label: 'no_strip' }, NOW)
    await logPilot(db, admin.id, { kind: 'ocr.fail', count: 1, label: 'file' }, NOW)
    expect(await logPilot(db, admin.id, { kind: 'ocr.fail', count: 1, label: 'Ahmed A123' }, NOW)).toEqual({ ok: false, error: 'invalid' })
    await logPilot(db, admin.id, { kind: 'ocr.review', count: 20, ms: 600_000 }, NOW)
    await logPilot(db, admin.id, { kind: 'issue', label: 'بطء البوابة أو توقفها' }, NOW)
    await db.run(`INSERT INTO settings (key, value) VALUES ('pilot_manual_minutes', '15')`)
    const r = await pilotReport(db, { from: '2026-12-01', to: '2026-12-31' })
    expect(r.failures).toEqual({ file: 1, no_strip: 2, partial: 0 })
    expect(r.ocr.reviewSecondsPerPassport).toBe(30)
    expect(r.issues).toEqual([{ label: 'بطء البوابة أو توقفها', count: 1 }])
    // 20 passports: 15 min each by hand vs 3 s reading + 30 s review each = 300 - 11 = 289 minutes saved.
    expect(r.saved).toEqual({ manualMinutes: 15, passports: 20, minutesSaved: 289 })
  })
})
