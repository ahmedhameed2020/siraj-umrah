/**
 * Visa applications: one record per attempt to get a pilgrim a visa for a trip, with everything that
 * happened to it. Submitting is kept apart from issuing, and issuing apart from matching the visa image
 * (visa.ts). Pilgrims' visa status follows the application, so the existing pipeline stays the one place
 * that works out who is waiting on what.
 *
 * Safety rules:
 * - Only one live application per pilgrim and trip (a database rule, not the passport number).
 * - Whoever claims an application holds it for a few minutes; nobody else can submit it meanwhile.
 * - A result nobody is sure of («غير مؤكد») is never sent again by itself: a person decides.
 * - Every change bumps a version, so two people acting at once cannot both win.
 */
import type { Db, SqlStatement } from './db'
import { tripProgress, visaStatusStatements, type VisaStatus } from './pipeline'
import { permissionsOf } from './permissions'
import type { StaffMember } from './staff'

export type AppStatus = 'queued' | 'submitting' | 'submitted' | 'uncertain' | 'failed' | 'issued' | 'rejected' | 'withdrawn'
export const APP_STATUS_NAMES: Record<AppStatus, string> = {
  queued: 'في الطابور', submitting: 'قيد التقديم', submitted: 'قُدِّم', uncertain: 'غير مؤكد', failed: 'تعذّر التقديم',
  issued: 'صدرت', rejected: 'رُفض', withdrawn: 'سُحب',
}
export type ErrorCategory = 'data' | 'document' | 'portal' | 'otp' | 'payment' | 'duplicate' | 'other'
export const ERROR_NAMES: Record<ErrorCategory, string> = {
  data: 'بيانات ناقصة أو خاطئة', document: 'مستند مرفوض', portal: 'عطل في البوابة', otp: 'رمز التحقق', payment: 'الرسوم',
  duplicate: 'طلب سابق موجود', other: 'سبب آخر',
}
export type RejectCategory = 'documents' | 'data' | 'eligibility' | 'quota' | 'other'
export const REJECT_NAMES: Record<RejectCategory, string> = {
  documents: 'المستندات', data: 'البيانات', eligibility: 'الأهلية', quota: 'اكتمال الحصة', other: 'سبب آخر',
}
export const LEASE_MINUTES = 10

/** Every move an application may make. Nothing changes state except through this table. */
export const TRANSITIONS: Record<AppStatus, AppStatus[]> = {
  queued: ['submitting', 'submitted', 'withdrawn'],
  submitting: ['submitting', 'submitted', 'uncertain', 'failed', 'queued'],
  failed: ['submitting', 'submitted', 'withdrawn'],
  uncertain: ['submitted', 'queued'],
  submitted: ['issued', 'rejected'],
  issued: [],
  rejected: [],
  withdrawn: [],
}
type Source = 'manual' | 'connector' | 'system'

export interface Application {
  id: string; pilgrim_id: string; booking_id: string; trip_id: string; batch_id: string | null; portal: string
  reference: string | null; status: AppStatus; lock_by: string | null; lock_until: string | null
  submitted_at: string | null; issued_at: string | null; visa_no: string | null; assigned_to: string | null
  error_category: string | null; error_note: string | null; idempotency_key: string; version: number
  created_at: string; updated_at: string
}
export interface ApplicationRow extends Application { name_ar: string; number: string; batch_name: string | null; lock_name: string | null }

const clean = (s: unknown, max = 80) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)

function attempt(appId: string, event: string, from: AppStatus | null, to: AppStatus | null, source: Source, staffId: string | null, detail: Record<string, unknown>, now: Date): SqlStatement {
  return {
    sql: `INSERT INTO visa_attempts (id, application_id, event, from_status, to_status, source, detail, staff_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [crypto.randomUUID(), appId, event, from, to, source, JSON.stringify(detail), staffId, now.toISOString()],
  }
}

/** Only statements that run after a guarded change are kept when that change wins; this wraps them. */
function onlyIfWon(stmt: SqlStatement, appId: string, version: number): SqlStatement {
  const guard = `EXISTS (SELECT 1 FROM visa_applications WHERE id = '${appId.replace(/'/g, "''")}' AND version = ${version + 1})`
  if (/^\s*INSERT INTO [^(]+\([^)]+\) VALUES/i.test(stmt.sql)) {
    return { sql: stmt.sql.replace(/VALUES\s*\(([^)]*)\)\s*$/i, (_m, v) => `SELECT ${v} WHERE ${guard}`), params: stmt.params }
  }
  if (/^\s*INSERT INTO [^(]+\([^)]+\)\s*SELECT/i.test(stmt.sql) || /^\s*UPDATE/i.test(stmt.sql)) {
    return { sql: /WHERE/i.test(stmt.sql) ? stmt.sql.replace(/WHERE/i, `WHERE ${guard} AND`) : `${stmt.sql} WHERE ${guard}`, params: stmt.params }
  }
  return stmt
}

/**
 * Moves an application from one of the allowed states to the next, with its log line and, when the
 * pilgrim's visa status should follow, that too, all in one step that only one caller can win.
 */
async function move(
  db: Db, app: Application, to: AppStatus, set: Record<string, unknown>, event: string, source: Source, staffId: string | null,
  detail: Record<string, unknown> = {}, pilgrimStatus?: VisaStatus, now = new Date(),
): Promise<boolean> {
  if (!TRANSITIONS[app.status].includes(to)) return false
  const cols = Object.keys(set)
  const update: SqlStatement = {
    sql: `UPDATE visa_applications SET status = ?, version = version + 1, updated_at = ?${cols.map((c) => `, ${c} = ?`).join('')}
          WHERE id = ? AND version = ? AND status = ?`,
    params: [to, now.toISOString(), ...cols.map((c) => set[c] as string | number | null), app.id, app.version, app.status],
  }
  const after = [attempt(app.id, event, app.status, to, source, staffId, detail, now), ...(pilgrimStatus ? visaStatusStatements([app.pilgrim_id], pilgrimStatus, staffId) : [])]
  const results = await db.batch([update, ...after.map((s) => onlyIfWon(s, app.id, app.version))])
  return results[0].changes === 1
}

const load = (db: Db, id: string) => db.first<Application>('SELECT * FROM visa_applications WHERE id = ?', id)

/**
 * Puts ready pilgrims in the work queue, optionally as a named batch. Ready means the pipeline has them
 * waiting on the campaign's visa that was never applied for: papers in, and payment as the trip requires.
 */
export async function prepareApplications(
  db: Db, tripId: string, pilgrimIds: string[], staff: StaffMember, options: { batchName?: string; portal?: string }, now: Date, retried = false,
): Promise<{ ok: true; batchId: string | null; created: string[]; skipped: { pilgrimId: string; reason: 'not_found' | 'no_visa' | 'not_ready' | 'open' }[] } | { ok: false; error: 'invalid' }> {
  const ids = [...new Set(pilgrimIds)]
  if (ids.length === 0 || ids.length > 200) return { ok: false, error: 'invalid' }
  const progress = new Map((await tripProgress(db, tripId)).map((p) => [p.pilgrim_id, p]))
  const open = new Set((await db.all<{ pilgrim_id: string }>(`SELECT pilgrim_id FROM visa_applications WHERE trip_id = ? AND status NOT IN ('rejected', 'withdrawn')`, tripId)).map((r) => r.pilgrim_id))
  const skipped: { pilgrimId: string; reason: 'not_found' | 'no_visa' | 'not_ready' | 'open' }[] = []
  const take: { pilgrimId: string; bookingId: string }[] = []
  for (const id of ids) {
    const p = progress.get(id)
    if (!p) skipped.push({ pilgrimId: id, reason: 'not_found' })
    else if (p.visa === 'na') skipped.push({ pilgrimId: id, reason: 'no_visa' })
    else if (open.has(id)) skipped.push({ pilgrimId: id, reason: 'open' })
    else if (p.stage !== 'visa' || (p.visa !== 'none' && p.visa !== 'rejected')) skipped.push({ pilgrimId: id, reason: 'not_ready' })
    else take.push({ pilgrimId: id, bookingId: p.booking_id })
  }
  if (take.length === 0) return { ok: true, batchId: null, created: [], skipped }
  const batchName = clean(options.batchName)
  const batchId = batchName ? crypto.randomUUID() : null
  const portal = clean(options.portal, 30) || 'manual'
  const created = take.map(() => crypto.randomUUID())
  const statements: SqlStatement[] = [
    ...(batchId ? [{ sql: 'INSERT INTO visa_batches (id, trip_id, name, created_by) VALUES (?, ?, ?, ?)', params: [batchId, tripId, batchName, staff.id] }] : []),
    ...take.flatMap((t, i) => [
      { sql: `INSERT INTO visa_applications (id, pilgrim_id, booking_id, trip_id, batch_id, portal, status, assigned_to, idempotency_key, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?)`,
        params: [created[i], t.pilgrimId, t.bookingId, tripId, batchId, portal, staff.id, crypto.randomUUID(), now.toISOString(), now.toISOString()] },
      attempt(created[i], 'queued', null, 'queued', 'manual', staff.id, batchName ? { batch: batchName } : {}, now),
    ]),
  ]
  try {
    await db.batch(statements)
  } catch (e) {
    // Someone queued one of them a moment ago: nothing was written, so look again once with the fresh picture.
    if (retried) throw e
    return prepareApplications(db, tripId, ids, staff, options, now, true)
  }
  return { ok: true, batchId, created, skipped }
}

/** Takes an application to submit it, for a few minutes. Only one person holds it at a time. */
export async function claimApplication(db: Db, id: string, staff: StaffMember, now: Date, leaseMinutes = LEASE_MINUTES): Promise<{ ok: true; application: Application } | { ok: false; error: 'not_found' | 'locked' | 'uncertain' | 'state' }> {
  await sweepStale(db, now)
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status === 'submitting') return { ok: false, error: 'locked' }
  if (app.status === 'uncertain') return { ok: false, error: 'uncertain' }
  if (app.status !== 'queued' && app.status !== 'failed') return { ok: false, error: 'state' }
  const until = new Date(now.getTime() + leaseMinutes * 60_000).toISOString()
  const won = await move(db, app, 'submitting', { lock_by: staff.id, lock_until: until }, 'claimed', 'manual', staff.id, {}, undefined, now)
  if (!won) return { ok: false, error: 'locked' }
  return { ok: true, application: (await load(db, id))! }
}

/**
 * The outcome of submitting. The connector reports only on an application its staff member holds.
 * By hand («manual»), a person can also record a submission made outside the system from the queue,
 * or settle a failure. The same «submitted» arriving twice is accepted once.
 */
export async function recordSubmission(
  db: Db, id: string, input: { outcome: 'submitted' | 'uncertain' | 'failed'; reference?: string; category?: ErrorCategory; note?: string },
  staff: StaffMember, source: Source, now: Date,
): Promise<{ ok: true; repeated?: true } | { ok: false; error: 'not_found' | 'locked' | 'state' | 'invalid' | 'uncertain' }> {
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status === 'uncertain' && source === 'connector') {
    // The claim ran out before this arrived. Keep what the connector saw for the person who settles it; change nothing.
    await db.batch([attempt(app.id, 'late_result', 'uncertain', null, source, staff.id, { outcome: input.outcome, ...(clean(input.reference, 60) ? { reference: clean(input.reference, 60) } : {}) }, now)])
    return { ok: false, error: 'uncertain' }
  }
  const reference = clean(input.reference, 60) || null
  if (input.outcome === 'submitted' && app.status === 'submitted') {
    return !reference || reference === app.reference ? { ok: true, repeated: true } : { ok: false, error: 'state' }
  }
  if (input.outcome === 'failed' && input.category && !(input.category in ERROR_NAMES)) return { ok: false, error: 'invalid' }
  const held = app.status === 'submitting'
  if (held && app.lock_by !== staff.id) return { ok: false, error: 'locked' }
  const byHand = source === 'manual' && (app.status === 'queued' || app.status === 'failed')
  if (!held && !byHand) return { ok: false, error: 'state' }
  const note = clean(input.note, 300) || null
  const unlock = { lock_by: null, lock_until: null }
  const won =
    input.outcome === 'submitted'
      ? await move(db, app, 'submitted', { ...unlock, reference, submitted_at: now.toISOString(), error_category: null, error_note: null }, 'submitted', source, staff.id, reference ? { reference } : {}, 'applied', now)
      : input.outcome === 'uncertain'
        ? await move(db, app, 'uncertain', { ...unlock, error_note: note }, 'uncertain', source, staff.id, note ? { note } : {}, undefined, now)
        : await move(db, app, 'failed', { ...unlock, error_category: input.category ?? 'other', error_note: note }, 'failed', source, staff.id, { category: input.category ?? 'other' }, undefined, now)
  return won ? { ok: true } : { ok: false, error: 'locked' }
}

/**
 * «تعذّر التقديم» entered by hand from the list: the application is held first, as the connector would hold it,
 * so a failure is only recorded by whoever is working on it and never over someone else's claim.
 */
export async function failByHand(
  db: Db, id: string, input: { category: ErrorCategory; note?: string }, staff: StaffMember, now: Date,
): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'locked' | 'state' | 'invalid' | 'uncertain' }> {
  if (!(input.category in ERROR_NAMES)) return { ok: false, error: 'invalid' }
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (!(app.status === 'submitting' && app.lock_by === staff.id)) {
    const claim = await claimApplication(db, id, staff, now)
    if (!claim.ok) return claim
  }
  const r = await recordSubmission(db, id, { outcome: 'failed', category: input.category, note: input.note }, staff, 'manual', now)
  return r.ok ? { ok: true } : r
}

/** The holder keeps the claim while still working. A claim that already ran out is unclear and cannot be revived. */
export async function renewClaim(db: Db, id: string, staff: StaffMember, now: Date, leaseMinutes = LEASE_MINUTES): Promise<{ ok: true; lockUntil: string } | { ok: false; error: 'not_found' | 'locked' | 'uncertain' | 'state' }> {
  await sweepStale(db, now)
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status === 'uncertain') return { ok: false, error: 'uncertain' }
  if (app.status !== 'submitting') return { ok: false, error: 'state' }
  if (app.lock_by !== staff.id) return { ok: false, error: 'locked' }
  const lockUntil = new Date(now.getTime() + leaseMinutes * 60_000).toISOString()
  return (await move(db, app, 'submitting', { lock_until: lockUntil }, 'renewed', 'manual', staff.id, {}, undefined, now)) ? { ok: true, lockUntil } : { ok: false, error: 'locked' }
}

/** The holder lets go before anything was sent: the application goes back to the queue. */
export async function releaseClaim(db: Db, id: string, staff: StaffMember, now: Date): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'locked' | 'uncertain' | 'state' }> {
  await sweepStale(db, now)
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status === 'uncertain') return { ok: false, error: 'uncertain' }
  if (app.status !== 'submitting') return { ok: false, error: 'state' }
  if (app.lock_by !== staff.id) return { ok: false, error: 'locked' }
  return (await move(db, app, 'queued', { lock_by: null, lock_until: null }, 'released', 'manual', staff.id, {}, undefined, now)) ? { ok: true } : { ok: false, error: 'locked' }
}

/** Claims that ran out of time while submitting: nobody knows whether the portal received them. */
export async function sweepStale(db: Db, now: Date): Promise<number> {
  const stale = await db.all<Application>(`SELECT * FROM visa_applications WHERE status = 'submitting' AND lock_until < ?`, now.toISOString())
  let n = 0
  for (const app of stale) {
    if (await move(db, app, 'uncertain', { lock_by: null, lock_until: null, error_note: 'انتهى وقت التقديم دون نتيجة' }, 'expired', 'system', null, {}, undefined, now)) n++
  }
  return n
}

/** A person settles an unclear result: it reached the portal (with its reference if known), or it did not and may be sent again. */
export async function resolveUncertain(db: Db, id: string, input: { decision: 'submitted' | 'not_submitted'; reference?: string }, staff: StaffMember, now: Date): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'state' }> {
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status !== 'uncertain') return { ok: false, error: 'state' }
  const reference = clean(input.reference, 60) || null
  const won = input.decision === 'submitted'
    ? await move(db, app, 'submitted', { reference, submitted_at: now.toISOString(), error_note: null }, 'resolved_submitted', 'manual', staff.id, reference ? { reference } : {}, 'applied', now)
    : await move(db, app, 'queued', { error_note: null }, 'resolved_not_submitted', 'manual', staff.id, {}, undefined, now)
  return won ? { ok: true } : { ok: false, error: 'state' }
}

/** The portal's answer on a submitted application: issued with its visa number, or rejected with the reason. */
export async function recordDecision(
  db: Db, id: string, input: { result: 'issued'; visa_no: string } | { result: 'rejected'; category: RejectCategory; note?: string },
  staff: StaffMember, source: Source, now: Date,
): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'state' | 'invalid' }> {
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status !== 'submitted') return { ok: false, error: 'state' }
  if (input.result === 'issued') {
    const visaNo = clean(input.visa_no, 30).replace(/\s+/g, '')
    if (!/^[A-Za-z0-9-]{4,30}$/.test(visaNo)) return { ok: false, error: 'invalid' }
    const won = await move(db, app, 'issued', { visa_no: visaNo, issued_at: now.toISOString() }, 'issued', source, staff.id, {}, 'issued', now)
    return won ? { ok: true } : { ok: false, error: 'state' }
  }
  if (!(input.category in REJECT_NAMES)) return { ok: false, error: 'invalid' }
  const note = clean(input.note, 300) || null
  const won = await move(db, app, 'rejected', { error_category: input.category, error_note: note }, 'rejected', source, staff.id, { category: input.category }, 'rejected', now)
  return won ? { ok: true } : { ok: false, error: 'state' }
}

/** Takes an application out of the queue. Only one that was never sent: queued or failed before sending. */
export async function withdrawApplication(db: Db, id: string, staff: StaffMember, now: Date): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'state' }> {
  const app = await load(db, id)
  if (!app) return { ok: false, error: 'not_found' }
  if (app.status !== 'queued' && app.status !== 'failed') return { ok: false, error: 'state' }
  return (await move(db, app, 'withdrawn', {}, 'withdrawn', 'manual', staff.id, {}, undefined, now)) ? { ok: true } : { ok: false, error: 'state' }
}

export function applicationsForTrip(db: Db, tripId: string): Promise<ApplicationRow[]> {
  return db.all<ApplicationRow>(
    `SELECT a.*, p.name_ar, b.number, vb.name AS batch_name, s.name AS lock_name
     FROM visa_applications a JOIN pilgrims p ON p.id = a.pilgrim_id JOIN bookings b ON b.id = a.booking_id
     LEFT JOIN visa_batches vb ON vb.id = a.batch_id LEFT JOIN staff s ON s.id = a.lock_by
     WHERE a.trip_id = ? ORDER BY a.created_at, a.rowid`, tripId)
}

export function attemptsOf(db: Db, id: string): Promise<{ event: string; from_status: string | null; to_status: string | null; source: string; detail: string; staff_name: string | null; created_at: string }[]> {
  return db.all(
    `SELECT t.event, t.from_status, t.to_status, t.source, t.detail, s.name AS staff_name, t.created_at
     FROM visa_attempts t LEFT JOIN staff s ON s.id = t.staff_id WHERE t.application_id = ? ORDER BY t.created_at, t.rowid`, id)
}

/** Opens (or finds) the live application for a pilgrim whose booking includes the visa, without the readiness check. */
async function openFor(db: Db, pilgrimId: string, staff: StaffMember, now: Date): Promise<Application | 'not_found' | 'no_visa'> {
  const p = await db.first<{ booking_id: string; trip_id: string; service: string }>(
    'SELECT p.booking_id, b.trip_id, b.service FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ?', pilgrimId)
  if (!p) return 'not_found'
  if (p.service === 'trip') return 'no_visa'
  const open = await db.first<Application>(`SELECT * FROM visa_applications WHERE pilgrim_id = ? AND trip_id = ? AND status NOT IN ('rejected', 'withdrawn')`, pilgrimId, p.trip_id)
  if (open) return open
  const id = crypto.randomUUID()
  await db.batch([
    { sql: `INSERT INTO visa_applications (id, pilgrim_id, booking_id, trip_id, portal, status, assigned_to, idempotency_key, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'manual', 'queued', ?, ?, ?, ?)`, params: [id, pilgrimId, p.booking_id, p.trip_id, staff.id, crypto.randomUUID(), now.toISOString(), now.toISOString()] },
    attempt(id, 'queued', null, 'queued', 'manual', staff.id, { from: 'legacy' }, now),
  ])
  return (await load(db, id))!
}

type LegacyStatus = 'none' | 'applied' | 'issued' | 'rejected'
type Refusal = 'not_found' | 'no_visa' | 'state' | 'locked' | 'forbidden' | 'invalid'

/**
 * The older visa buttons (booking page, pipeline board) set a pilgrim's visa status in one step. They now
 * go through the same applications and rules: «قُدِّمت» records a submission, «صدرت» needs its visa number
 * (one pilgrim at a time) and the right to verify, «رُفضت» the right to verify, and «لم تُقدَّم» only takes
 * back an application that was never sent.
 */
export async function applyVisaStatus(
  db: Db, pilgrimIds: string[], status: LegacyStatus, staff: StaffMember, input: { visaNo?: string; category?: RejectCategory; note?: string; reference?: string }, now: Date,
): Promise<{ ok: true; changed: number; refused: { pilgrimId: string; error: Refusal }[] } | { ok: false; error: 'forbidden' | 'invalid' | 'visa_no' }> {
  const ids = [...new Set(pilgrimIds.filter(Boolean))]
  if (!['none', 'applied', 'issued', 'rejected'].includes(status) || ids.length === 0 || ids.length > 200) return { ok: false, error: 'invalid' }
  const perms = await permissionsOf(db, staff)
  const need = status === 'none' ? 'visa.prepare' : status === 'applied' ? 'visa.submit' : 'visa.verify'
  if (!perms.has(need)) return { ok: false, error: 'forbidden' }
  const visaNo = clean(input.visaNo, 30).replace(/\s+/g, '')
  if (status === 'issued' && (ids.length !== 1 || !/^[A-Za-z0-9-]{4,30}$/.test(visaNo))) return { ok: false, error: 'visa_no' }

  let changed = 0
  const refused: { pilgrimId: string; error: Refusal }[] = []
  for (const id of ids) {
    const r = await one(id)
    if (r === true) changed++
    else if (r) refused.push({ pilgrimId: id, error: r })
  }
  return { ok: true, changed, refused }

  /** true when something changed, null when it already was so, or why it was refused. */
  async function one(pilgrimId: string): Promise<true | null | Refusal> {
    if (status === 'none') {
      const p = await db.first<{ trip_id: string; service: string }>('SELECT b.trip_id, b.service FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ?', pilgrimId)
      if (!p) return 'not_found'
      if (p.service === 'trip') return 'no_visa'
      const open = await db.first<Application>(`SELECT * FROM visa_applications WHERE pilgrim_id = ? AND trip_id = ? AND status NOT IN ('rejected', 'withdrawn')`, pilgrimId, p.trip_id)
      if (!open) return (await db.first<{ visa_status: string }>('SELECT visa_status FROM pilgrims WHERE id = ?', pilgrimId))?.visa_status === 'none' ? null : 'state'
      const w = await withdrawApplication(db, open.id, staff, now)
      return w.ok ? true : w.error
    }
    let app = await openFor(db, pilgrimId, staff, now)
    if (typeof app === 'string') return app
    // Reaching «submitted» first, by hand, when the button skips that step.
    if (app.status !== 'submitted' && app.status !== 'issued') {
      if (!perms.has('visa.submit')) return 'forbidden'
      const r = app.status === 'uncertain'
        ? await resolveUncertain(db, app.id, { decision: 'submitted', reference: input.reference }, staff, now)
        : await recordSubmission(db, app.id, { outcome: 'submitted', reference: input.reference }, staff, 'manual', now)
      if (!r.ok) return r.error === 'not_found' ? 'not_found' : r.error === 'locked' ? 'locked' : 'state'
      if (status === 'applied') return true
      app = (await load(db, app.id))!
    } else if (status === 'applied') return app.status === 'submitted' ? null : 'state'
    if (status === 'issued') {
      if (app.status === 'issued') return app.visa_no === visaNo ? null : 'state'
      const r = await recordDecision(db, app.id, { result: 'issued', visa_no: visaNo }, staff, 'manual', now)
      return r.ok ? true : r.error === 'invalid' ? 'invalid' : 'state'
    }
    if (app.status !== 'submitted') return 'state'
    const r = await recordDecision(db, app.id, { result: 'rejected', category: input.category && input.category in REJECT_NAMES ? input.category : 'other', note: input.note }, staff, 'manual', now)
    return r.ok ? true : 'state'
  }
}
