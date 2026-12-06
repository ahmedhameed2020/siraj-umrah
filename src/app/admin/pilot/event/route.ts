import { getDb } from '@/lib/env'
import { logPilot } from '@/lib/pilot'
import { getStaff } from '@/lib/session'

/** Records one pilot measure (or a note) from a signed-in staff member. Form posts come back to the pilot page. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return Response.json({ ok: false }, { status: 401 })
  const isForm = (request.headers.get('content-type') ?? '').includes('form')
  let body: Record<string, unknown>
  try { if (isForm) { const f = await request.formData(); body = { kind: f.get('kind'), label: f.get('label'), other: f.get('other') } } else body = await request.json() } catch { return Response.json({ ok: false }, { status: 400 }) }
  const label = String(body.label ?? '').trim() || String(body.other ?? '').trim()
  const r = await logPilot(db, staff.id, { kind: String(body.kind ?? ''), count: body.count == null ? undefined : Number(body.count), ms: body.ms == null ? undefined : Number(body.ms), label: label || undefined }, new Date())
  if (isForm) return new Response(null, { status: 303, headers: { Location: new URL(`/admin/pilot?${r.ok ? 'done=1' : 'error=1'}`, request.url).toString() } })
  return Response.json(r, { status: r.ok ? 200 : 400 })
}
