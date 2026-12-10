import { markAppSeen } from '@/lib/device'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** ADR-012: the portal opened as an installed app on a signed-in pilgrim's phone. Throttled in markAppSeen. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) return new Response('Unauthorized', { status: 401 })
  await markAppSeen(db, bookingId, new Date())
  return Response.json({ ok: true })
}
