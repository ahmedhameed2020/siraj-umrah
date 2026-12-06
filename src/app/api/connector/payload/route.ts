import { connectorKey, connectorPayload, redeemToken } from '@/lib/connector'
import { STATUS, allowedOrigin, bearer, reply } from '@/lib/connectorHttp'
import { getDb, getEnv } from '@/lib/env'

export async function OPTIONS(request: Request) {
  return reply({}, 204, await allowedOrigin(await getDb(), request))
}

/** The connector spends its fill token for the fields of one application. Nothing here is logged. */
export async function POST(request: Request) {
  const db = await getDb()
  const origin = await allowedOrigin(db, request)
  if (request.headers.get('origin') && !origin) return reply({ ok: false, error: 'origin' }, 403, null)
  const key = await connectorKey(db, (await getEnv()).CONNECTOR_SECRET)
  const r = await redeemToken(db, key, bearer(request), 'fill', new Date())
  if (!r.ok) return reply({ ok: false, error: r.error }, STATUS[r.error] ?? 400, origin)
  const payload = await connectorPayload(db, r.applicationId)
  return payload ? reply({ ok: true, ...payload }, 200, origin) : reply({ ok: false, error: 'not_found' }, 404, origin)
}
