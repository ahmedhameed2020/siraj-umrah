import { getDb } from '@/lib/env'
import { rateLimit } from '@/lib/guard'
import { getVapid, removeSubscription, saveSubscription, type PushSub } from '@/lib/push'
import { getPilgrimBooking, getStaff, signingKey } from '@/lib/session'
import { saveStaffSubscription } from '@/lib/staffPush'

export const dynamic = 'force-dynamic'

/** The public half of the server's push key, which a browser needs to subscribe. */
export async function GET() {
  const { publicKey } = await getVapid(await getDb())
  return Response.json({ publicKey }, { headers: { 'cache-control': 'no-store' } })
}

/**
 * Save this browser's subscription, tied to the booking if the pilgrim is signed in.
 * With `"staff": true` it is a staff phone instead, and a signed-in staff session is required (ADR-007).
 */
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
  let sub: PushSub & { staff?: unknown }
  try { sub = JSON.parse(text) } catch { return new Response('Bad request', { status: 400 }) }
  if (sub && typeof sub === 'object' && sub.staff === true) {
    const staff = await getStaff(db)
    if (!staff) return new Response('Unauthorized', { status: 401 })
    const saved = await saveStaffSubscription(db, { endpoint: sub.endpoint, keys: sub.keys }, staff.id, now)
    return saved ? Response.json({ ok: true }) : new Response('Bad subscription', { status: 400 })
  }
  const ok = await saveSubscription(db, sub, await getPilgrimBooking(db), now)
  return ok ? Response.json({ ok: true }) : new Response('Bad subscription', { status: 400 })
}

/** «إيقاف» in مساعدة ← الإعدادات: forget this phone's subscription (the browser unsubscribes too). */
export async function DELETE(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  let endpoint: unknown
  try { endpoint = (await request.json() as { endpoint?: unknown }).endpoint } catch { return new Response('Bad request', { status: 400 }) }
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return new Response('Bad request', { status: 400 })
  const db = await getDb()
  await removeSubscription(db, await getPilgrimBooking(db), endpoint)
  return Response.json({ ok: true })
}
