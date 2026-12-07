import { featureState } from '@/lib/features'
import { assignBatch } from '@/lib/visaReport'
import { getDb } from '@/lib/env'
import { permissionsOf, type Perm } from '@/lib/permissions'
import { getStaff } from '@/lib/session'
import {
  claimApplication, failByHand, prepareApplications, recordDecision, recordSubmission, resolveUncertain, withdrawApplication,
  type ErrorCategory, type RejectCategory,
} from '@/lib/visaApps'

const NEEDS: Record<string, Perm> = {
  prepare: 'visa.prepare', withdraw: 'visa.prepare', submitted: 'visa.submit', failed: 'visa.submit', uncertain: 'visa.submit',
  'resolve-submitted': 'visa.submit', 'resolve-not': 'visa.submit', issued: 'visa.verify', rejected: 'visa.verify', bulk: 'visa.verify', assign: 'visa.manage',
}

/** Every visa centre step, each checked against the staff member's visa rights. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return Response.redirect(new URL('/admin/login', request.url), 303)
  if (!(await featureState(db)).visaCentre) return Response.redirect(new URL('/admin/visa', request.url), 303)
  const form = await request.formData().catch(() => new FormData())
  const text = (k: string) => String(form.get(k) ?? '').trim()
  const op = text('op')
  const backRaw = text('back')
  const back = backRaw.startsWith('/admin/visa') ? backRaw : '/admin/visa'
  const to = (params: Record<string, string>) => {
    const u = new URL(back, request.url)
    for (const k of ['done', 'error', 'skipped', 'n', 'open']) u.searchParams.delete(k)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    return new Response(null, { status: 303, headers: { Location: u.toString() } })
  }
  const need = NEEDS[op]
  if (!need) return new Response('Not found', { status: 404 })
  if (!(await permissionsOf(db, staff)).has(need)) return to({ error: 'forbidden' })
  const now = new Date()
  const id = text('appId')

  if (op === 'prepare') {
    const ids = form.getAll('pilgrim').map(String)
    if (!ids.length) return to({ error: 'none' })
    const r = await prepareApplications(db, text('tripId'), ids, staff, { batchName: text('batch') }, now)
    if (!r.ok) return to({ error: 'none' })
    return to({ done: 'queued', s: 'processing', ...(r.skipped.length ? { skipped: String(r.skipped.length) } : {}) })
  }
  if (op === 'assign') {
    const r = await assignBatch(db, text('batchId'), text('staffId') || null, staff, now)
    return r.ok ? to({ done: 'assigned' }) : to({ error: r.error })
  }
  if (op === 'bulk') {
    // Lines the page read from the portal's results: «id|issued|visaNo» or «id|rejected|category». Each goes
    // through the same check as one entered by hand; a line that no longer fits is counted, never forced.
    let done = 0, skipped = 0
    for (const line of form.getAll('line').map(String).slice(0, 500)) {
      const [appId, result, value] = line.split('|')
      const r = result === 'issued' ? await recordDecision(db, appId, { result: 'issued', visa_no: value ?? '' }, staff, 'manual', now)
        : result === 'rejected' ? await recordDecision(db, appId, { result: 'rejected', category: (value || 'other') as RejectCategory, note: 'من قائمة البوابة' }, staff, 'manual', now)
        : { ok: false as const }
      if (r.ok) done++; else skipped++
    }
    if (!done && !skipped) return to({ error: 'none' })
    return to({ done: 'bulk', n: String(done), ...(skipped ? { skipped: String(skipped) } : {}), s: 'submitted' })
  }
  const result =
    op === 'submitted' ? await submitByHand(id, text('reference'))
    : op === 'failed' ? await failByHand(db, id, { category: text('category') as ErrorCategory, note: text('note') }, staff, now)
    : op === 'uncertain' ? await uncertainByHand(id, text('note'))
    : op === 'resolve-submitted' ? await resolveUncertain(db, id, { decision: 'submitted', reference: text('reference') }, staff, now)
    : op === 'resolve-not' ? await resolveUncertain(db, id, { decision: 'not_submitted' }, staff, now)
    : op === 'issued' ? await recordDecision(db, id, { result: 'issued', visa_no: text('visaNo') }, staff, 'manual', now)
    : op === 'rejected' ? await recordDecision(db, id, { result: 'rejected', category: text('category') as RejectCategory, note: text('note') }, staff, 'manual', now)
    : await withdrawApplication(db, id, staff, now)
  if (!result.ok) return to({ error: result.error })
  const done = op.startsWith('resolve') ? 'resolved' : op === 'withdraw' ? 'withdrawn' : op
  return to({ done })

  // Marking «unclear» by hand needs the application held first, as the connector would.
  async function uncertainByHand(appId: string, note: string) {
    const claim = await claimApplication(db, appId, staff!, now)
    if (!claim.ok && claim.error !== 'locked') return claim
    return recordSubmission(db, appId, { outcome: 'uncertain', note }, staff!, 'manual', now)
  }
  async function submitByHand(appId: string, reference: string) {
    return recordSubmission(db, appId, { outcome: 'submitted', reference }, staff!, 'manual', now)
  }
}
