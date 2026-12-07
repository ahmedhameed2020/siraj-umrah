import { getDb } from '@/lib/env'
import { rateLimit } from '@/lib/guard'
import { getVapid, saveSubscription, type PushSub } from '@/lib/push'
import { getPilgrimBooking, signingKey } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** The public half of the server's push key, which a browser needs to subscribe. */
export async function GET() {
  const { publicKey } = await getVapid(await getDb())
  return Response.json({ publicKey }, { headers: { 'cache-control': 'no-store' } })
}

/** Save this browser's subscription, tied to the booking if the pilgrim is signed in. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const text = await request.text()
  if (text.length > 4000) return new Response('Too large', { status: 413 })
  const db = await getDb()
  const now = new Date()
  const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const allowed = await rateLimit(db, 'push', visitor, await signingKey(db), now, [{ minutes: 60, max: 20 }])
  if (!allowed.ok) return new Response('Too many', { status: 429 })
  let sub: PushSub
  try { sub = JSON.parse(text) } catch { return new Response('Bad request', { status: 400 }) }
  const ok = await saveSubscription(db, sub, await getPilgrimBooking(db), now)
  return ok ? Response.json({ ok: true }) : new Response('Bad subscription', { status: 400 })
}
