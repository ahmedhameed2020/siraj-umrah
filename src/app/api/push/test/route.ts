import { getDb } from '@/lib/env'
import { rateLimit } from '@/lib/guard'
import { sendTestPush } from '@/lib/push'
import { getPilgrimBooking, signingKey } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** «جرّب إشعارًا»: a signed-in pilgrim sends one test notification to this phone only (its own subscription). */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) return new Response('Unauthorized', { status: 401 })
  const now = new Date()
  const allowed = await rateLimit(db, 'push-test', bookingId, await signingKey(db), now, [{ minutes: 60, max: 5 }])
  if (!allowed.ok) return new Response('Too many', { status: 429 })
  let endpoint: unknown
  try { endpoint = (await request.json() as { endpoint?: unknown }).endpoint } catch { return new Response('Bad request', { status: 400 }) }
  if (typeof endpoint !== 'string') return new Response('Bad request', { status: 400 })
  const r = await sendTestPush(db, bookingId, endpoint)
  return r === 'sent' ? Response.json({ ok: true }) : new Response(r, { status: r === 'missing' ? 404 : 502 })
}
