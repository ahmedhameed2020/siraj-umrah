/** HTTP plumbing shared by the connector's endpoints: CORS for the allowed extension origins only, and no caching. */
import type { Db } from './db'
import { getSettings } from './trips'

export async function allowedOrigin(db: Db, request: Request): Promise<string | null> {
  const origin = request.headers.get('origin')
  if (!origin) return null
  // Chrome and Edge both give an extension an origin of chrome-extension:// and 32 letters a to p.
  const list = ((await getSettings(db)).connector_origins ?? '').split(/[\s,]+/).filter((o) => /^chrome-extension:\/\/[a-p]{32}$/.test(o))
  return list.includes(origin) ? origin : null
}

export function reply(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
      ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' } : {}),
    },
  })
}

export const bearer = (request: Request) => (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
export const STATUS: Record<string, number> = { disabled: 503, invalid: 401, expired: 401, used: 409, revoked: 401, forbidden: 403, state: 409, not_found: 404, locked: 409, uncertain: 409 }
