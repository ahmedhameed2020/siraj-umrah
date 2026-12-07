import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin, type StaffMember } from '@/lib/staff'
import {
  applicationsForTrip, attemptsOf, claimApplication, prepareApplications, recordDecision, recordSubmission, releaseClaim, renewClaim,
  failByHand, resolveUncertain, sweepStale, withdrawApplication,
} from '@/lib/visaApps'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-06T08:00:00Z')
const at = (min: number) => new Date(NOW.getTime() + min * 60_000)
let db: Db
let admin: StaffMember
let other: StaffMember
let ready: string // a pilgrim whose papers are in and who waits on the visa
let missing: string // one still missing papers
let tripOnly: string // one on a trip without visa

async function acceptAllDocs(pilgrimId: string) {
  for (const kind of ['passport', 'residence', 'photo']) {
    await db.run(`INSERT INTO documents (id, pilgrim_id, kind, r2_key, status) VALUES (?, ?, ?, 'k', 'accepted')`, crypto.randomUUID(), pilgrimId, kind)
  }
}
const visaStatus = async (id: string) => (await db.first<{ visa_status: string }>('SELECT visa_status FROM pilgrims WHERE id = ?', id))!.visa_status
const statusOf = async (appId: string) => (await db.first<{ status: string }>('SELECT status FROM visa_applications WHERE id = ?', appId))!.status

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  await db.run(`INSERT INTO staff (id, email, name, role, pass_hash, pass_salt) VALUES ('s2', 's2@example.com', 'موظف', 'booking', 'h', 'salt-salt-salt')`)
  other = { id: 's2', name: 'موظف', role: 'booking', must_change: 0 }
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سارة علي', name_en: 'Sara Ali', relation: 'زوجة', gender: 'female', passport_no: 'B7654321', qid: '29081800456', phone: undefined })] }), NOW)
  if (!r.ok) throw new Error('booking')
  ready = r.pilgrims[0].id; missing = r.pilgrims[1].id
  await acceptAllDocs(ready)
  const t = await createBooking(db, registration({ service: 'trip', lead: person({ passport_no: 'C1112223', qid: '28581800777', phone: '+97455500999', name_ar: 'خالد', name_en: 'Khaled' }) }), NOW)
  if (!t.ok) throw new Error('trip booking')
  tripOnly = t.pilgrims[0].id; await acceptAllDocs(tripOnly)
})

async function queued(): Promise<string> {
  const p = await prepareApplications(db, TRIP_ID, [ready], admin, { batchName: 'دفعة الأحد' }, NOW)
  if (!p.ok) throw new Error(p.error)
  return p.created[0]
}

describe('preparing applications', () => {
  test('queues only pilgrims who are ready, says why the others were left, and groups them in a batch', async () => {
    const p = await prepareApplications(db, TRIP_ID, [ready, missing, tripOnly], admin, { batchName: 'دفعة الأحد' }, NOW)
    if (!p.ok) throw new Error(p.error)
    expect(p.created).toHaveLength(1)
    expect(p.skipped).toEqual([{ pilgrimId: missing, reason: 'not_ready' }, { pilgrimId: tripOnly, reason: 'no_visa' }])
    const [app] = await applicationsForTrip(db, TRIP_ID)
    expect(app).toMatchObject({ pilgrim_id: ready, status: 'queued', batch_name: 'دفعة الأحد', portal: 'manual' })
    expect(app.idempotency_key).toMatch(/^[0-9a-f-]{36}$/)
  })

  test('a pilgrim with a live application is not queued twice', async () => {
    await queued()
    const again = await prepareApplications(db, TRIP_ID, [ready], admin, {}, NOW)
    expect(again).toMatchObject({ ok: true, created: [], skipped: [{ pilgrimId: ready, reason: 'open' }] })
  })
})

describe('submitting', () => {
  test('two people claiming at once: exactly one gets it', async () => {
    const id = await queued()
    const [a, b] = await Promise.all([claimApplication(db, id, admin, NOW), claimApplication(db, id, other, NOW)])
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1)
    expect([a, b].find((r) => !r.ok)).toMatchObject({ ok: false, error: 'locked' })
  })

  test('the holder records the submission; the pilgrim shows as applied, with the reference kept', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-778' }, other, 'connector', at(1))).toEqual({ ok: false, error: 'locked' })
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-778' }, admin, 'connector', at(1))).toEqual({ ok: true })
    expect(await visaStatus(ready)).toBe('applied')
    expect((await applicationsForTrip(db, TRIP_ID))[0]).toMatchObject({ status: 'submitted', reference: 'APP-778', lock_by: null })
    // The same result arriving twice changes nothing.
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-778' }, admin, 'connector', at(2))).toEqual({ ok: true, repeated: true })
    expect((await attemptsOf(db, id)).map((x) => x.event)).toEqual(['queued', 'claimed', 'submitted'])
  })

  test('a failure before sending frees the application to try again', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    await recordSubmission(db, id, { outcome: 'failed', category: 'data', note: 'تاريخ الانتهاء ناقص' }, admin, 'connector', at(1))
    expect(await statusOf(id)).toBe('failed')
    expect((await claimApplication(db, id, other, at(2))).ok).toBe(true)
  })
})

describe('results nobody is sure of', () => {
  test('an unclear result is never sent again on its own; a person decides', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    await recordSubmission(db, id, { outcome: 'uncertain', note: 'انقطعت الصفحة بعد الضغط على إرسال' }, admin, 'connector', at(1))
    expect(await claimApplication(db, id, admin, at(2))).toEqual({ ok: false, error: 'uncertain' })
    expect(await visaStatus(ready)).toBe('none')
    expect(await resolveUncertain(db, id, { decision: 'submitted', reference: 'APP-9' }, admin, at(3))).toEqual({ ok: true })
    expect(await statusOf(id)).toBe('submitted')
    expect(await visaStatus(ready)).toBe('applied')
  })

  test('a claim left open past its time becomes unclear, not free', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    expect(await sweepStale(db, at(5))).toBe(0)
    expect(await sweepStale(db, at(11))).toBe(1)
    expect(await statusOf(id)).toBe('uncertain')
    expect(await resolveUncertain(db, id, { decision: 'not_submitted' }, admin, at(12))).toEqual({ ok: true })
    expect(await statusOf(id)).toBe('queued')
  })
})

describe('issue and rejection are recorded apart from submitting', () => {
  test('a visa counts as issued only with its number, after it was submitted', async () => {
    const id = await queued()
    expect(await recordDecision(db, id, { result: 'issued', visa_no: '6001234567' }, admin, 'manual', NOW)).toEqual({ ok: false, error: 'state' })
    await claimApplication(db, id, admin, NOW)
    await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-1' }, admin, 'manual', at(1))
    expect(await recordDecision(db, id, { result: 'issued', visa_no: ' ' }, admin, 'manual', at(2))).toEqual({ ok: false, error: 'invalid' })
    expect(await recordDecision(db, id, { result: 'issued', visa_no: '6001234567' }, admin, 'manual', at(2))).toEqual({ ok: true })
    expect(await visaStatus(ready)).toBe('issued')
    expect((await applicationsForTrip(db, TRIP_ID))[0]).toMatchObject({ status: 'issued', visa_no: '6001234567' })
  })

  test('a rejection keeps its reason and leaves room for a fresh application', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-2' }, admin, 'manual', at(1))
    expect(await recordDecision(db, id, { result: 'rejected', category: 'documents', note: 'الصورة الشخصية مرفوضة' }, admin, 'manual', at(2))).toEqual({ ok: true })
    expect(await visaStatus(ready)).toBe('rejected')
    expect((await applicationsForTrip(db, TRIP_ID))[0]).toMatchObject({ status: 'rejected', error_category: 'documents' })
  })

  test('a submission entered by hand (done outside the system) is accepted from the queue', async () => {
    const id = await queued()
    // The connector cannot skip the claim.
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-3' }, admin, 'connector', NOW)).toEqual({ ok: false, error: 'state' })
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'APP-3' }, admin, 'manual', NOW)).toEqual({ ok: true })
    expect(await statusOf(id)).toBe('submitted')
    const second = await prepareApplications(db, TRIP_ID, [ready], admin, {}, NOW)
    expect(second).toMatchObject({ ok: true, created: [] })
  })
})

describe('withdrawing', () => {
  test('only what was never sent can be withdrawn', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    expect(await withdrawApplication(db, id, admin, at(1))).toEqual({ ok: false, error: 'state' })
    await recordSubmission(db, id, { outcome: 'failed', category: 'portal' }, admin, 'connector', at(1))
    expect(await withdrawApplication(db, id, admin, at(2))).toEqual({ ok: true })
    expect(await statusOf(id)).toBe('withdrawn')
    const again = await prepareApplications(db, TRIP_ID, [ready], admin, {}, at(3))
    expect(again).toMatchObject({ ok: true, created: [expect.any(String)] })
  })
})

describe('who needs a visa', () => {
  test('an Omani needs none, however the nationality was written', async () => {
    const { visaNeed } = await import('@/lib/visa')
    expect(visaNeed('trip', 'عُماني')).toBe('none')
    expect(visaNeed('trip', 'عماني')).toBe('none')
    expect(visaNeed('trip', 'مصري')).toBe('own')
  })
})

describe('holding an application while working on it', () => {
  test('the holder can renew before it runs out; nobody else can', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    expect(await renewClaim(db, id, other, at(8))).toEqual({ ok: false, error: 'locked' })
    expect(await renewClaim(db, id, admin, at(8))).toMatchObject({ ok: true })
    expect(await sweepStale(db, at(15))).toBe(0)
    expect(await sweepStale(db, at(19))).toBe(1)
  })

  test('a claim that already ran out cannot be renewed: it is unclear, and stays so', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    expect(await renewClaim(db, id, admin, at(11))).toEqual({ ok: false, error: 'uncertain' })
    expect(await statusOf(id)).toBe('uncertain')
  })

  test('the holder can let go before sending anything; it goes back to the queue', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    expect(await releaseClaim(db, id, other, at(1))).toEqual({ ok: false, error: 'locked' })
    expect(await releaseClaim(db, id, admin, at(1))).toEqual({ ok: true })
    expect(await statusOf(id)).toBe('queued')
    expect((await attemptsOf(db, id)).map((x) => x.event)).toEqual(['queued', 'claimed', 'released'])
  })

  test('a result arriving after the claim ran out is kept as evidence, without changing the state', async () => {
    const id = await queued()
    await claimApplication(db, id, admin, NOW)
    await sweepStale(db, at(11))
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'LATE-1' }, admin, 'connector', at(12))).toEqual({ ok: false, error: 'uncertain' })
    expect(await statusOf(id)).toBe('uncertain')
    const events = await attemptsOf(db, id)
    expect(events.at(-1)).toMatchObject({ event: 'late_result' })
    expect(JSON.parse(events.at(-1)!.detail)).toEqual({ outcome: 'submitted', reference: 'LATE-1' })
  })
})

describe('marking a failure by hand', () => {
  test('a queued application can be marked «تعذّر» by hand, keeping the reason, and stays workable', async () => {
    const id = await queued()
    const r = await failByHand(db, id, { category: 'document', note: 'الصورة غير واضحة' }, admin, at(1))
    expect(r).toEqual({ ok: true })
    const app = await db.first<{ status: string; error_category: string; error_note: string; lock_by: string | null }>('SELECT status, error_category, error_note, lock_by FROM visa_applications WHERE id = ?', id)
    expect(app).toEqual({ status: 'failed', error_category: 'document', error_note: 'الصورة غير واضحة', lock_by: null })
    expect(await failByHand(db, id, { category: 'portal' }, admin, at(2))).toEqual({ ok: true })
    expect(await statusOf(id)).toBe('failed')
    expect(await recordSubmission(db, id, { outcome: 'submitted', reference: 'R-9' }, admin, 'manual', at(3))).toEqual({ ok: true })
  })
  test('cannot mark a failure while someone else holds the application', async () => {
    const id = await queued()
    await claimApplication(db, id, other, at(1))
    expect(await failByHand(db, id, { category: 'data' }, admin, at(2))).toEqual({ ok: false, error: 'locked' })
  })
})
