import { connectorKey, startConnector } from '@/lib/connector'
import { STATUS } from '@/lib/connectorHttp'
import { getDb, getEnv } from '@/lib/env'
import { getStaff } from '@/lib/session'

/** The visa centre starts the connector on one application: same-site only, signed-in staff who may submit. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== new URL(request.url).host) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 })
  let appId = ''
  try { appId = String((await request.json()).appId ?? '') } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const key = await connectorKey(db, (await getEnv()).CONNECTOR_SECRET)
  const r = await startConnector(db, key, staff, appId, new Date())
  return Response.json(r, { status: r.ok ? 200 : STATUS[r.error] ?? 400, headers: { 'Cache-Control': 'no-store' } })
}
