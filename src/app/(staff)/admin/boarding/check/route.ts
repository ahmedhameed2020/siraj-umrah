import { checkIn, type Leg } from '@/lib/boarding'
import { getDb } from '@/lib/env'
import { getStaff } from '@/lib/session'

/** The scanner's call: mark one pilgrim as boarded. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return Response.json({ ok: false, error: 'signed_out' }, { status: 401 })
  let body: { tripId?: string; pilgrimId?: string; leg?: string; bus?: number | null }
  try { body = await request.json() } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const result = await checkIn(db, String(body.tripId ?? ''), String(body.pilgrimId ?? ''), body.leg as Leg, staff.id, new Date(), typeof body.bus === 'number' ? body.bus : null)
  return Response.json(result, { status: result.ok ? 200 : 404, headers: { 'Cache-Control': 'no-store' } })
}
