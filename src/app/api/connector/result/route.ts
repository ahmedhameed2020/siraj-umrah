import { connectorKey, redeemToken } from '@/lib/connector'
import { STATUS, allowedOrigin, bearer, reply } from '@/lib/connectorHttp'
import { getDb, getEnv } from '@/lib/env'
import { ERROR_NAMES, recordSubmission, type ErrorCategory } from '@/lib/visaApps'

export async function OPTIONS(request: Request) {
  return reply({}, 204, await allowedOrigin(await getDb(), request))
}

/**
 * The connector reports what happened once the staff member pressed submit on the portal: submitted (with
 * the portal's reference if it could read one), failed before sending, or not sure. «Issued» is never
 * accepted here: a visa is recorded as issued only from a confirmed result in the visa centre.
 */
export async function POST(request: Request) {
  const db = await getDb()
  const origin = await allowedOrigin(db, request)
  if (request.headers.get('origin') && !origin) return reply({ ok: false, error: 'origin' }, 403, null)
  let body: { outcome?: string; reference?: string; category?: string; note?: string }
  try { body = await request.json() } catch { return reply({ ok: false, error: 'invalid' }, 400, origin) }
  const outcome = body.outcome
  if (outcome !== 'submitted' && outcome !== 'uncertain' && outcome !== 'failed') return reply({ ok: false, error: 'invalid' }, 400, origin)
  const category = body.category && body.category in ERROR_NAMES ? (body.category as ErrorCategory) : undefined
  const key = await connectorKey(db, (await getEnv()).CONNECTOR_SECRET)
  const now = new Date()
  const r = await redeemToken(db, key, bearer(request), 'result', now)
  if (!r.ok) return reply({ ok: false, error: r.error }, STATUS[r.error] ?? 400, origin)
  const saved = await recordSubmission(db, r.applicationId, { outcome, reference: body.reference, category, note: body.note }, r.staff, 'connector', now)
  return saved.ok ? reply({ ok: true }, 200, origin) : reply({ ok: false, error: saved.error }, STATUS[saved.error] ?? 400, origin)
}
