import { featureState } from '@/lib/features'
import { getDb } from '@/lib/env'
import { can } from '@/lib/permissions'
import { getStaff } from '@/lib/session'
import { releaseClaim, renewClaim } from '@/lib/visaApps'

/** The holder of an application renews or releases the claim. Form posts return to the visa centre; fetch calls get JSON. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change || !(await can(db, staff, 'visa.submit'))) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 })
  if (!(await featureState(db)).visaCentre) return Response.json({ ok: false, error: 'disabled' }, { status: 503 })
  const isForm = (request.headers.get('content-type') ?? '').includes('form')
  let appId = '', op = '', back = '/admin/visa'
  try {
    if (isForm) { const f = await request.formData().catch(() => new FormData()); appId = String(f.get('appId') ?? ''); op = String(f.get('op') ?? ''); const b = String(f.get('back') ?? ''); if (b.startsWith('/admin/visa')) back = b }
    else { const j = await request.json(); appId = String(j.appId ?? ''); op = String(j.op ?? '') }
  } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const now = new Date()
  const r = op === 'renew' ? await renewClaim(db, appId, staff, now) : op === 'release' ? await releaseClaim(db, appId, staff, now) : { ok: false as const, error: 'invalid' as const }
  if (isForm) {
    const u = new URL(back, request.url); for (const k of ['done', 'error']) u.searchParams.delete(k)
    u.searchParams.set(r.ok ? 'done' : 'error', r.ok ? (op === 'renew' ? 'renewed' : 'released') : r.error)
    return new Response(null, { status: 303, headers: { Location: u.toString() } })
  }
  return Response.json(r, { status: r.ok ? 200 : 409, headers: { 'Cache-Control': 'no-store' } })
}
