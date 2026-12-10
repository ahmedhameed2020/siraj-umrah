import { completePilgrim, FILLABLE, type Fillable } from '@/lib/complete'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { qatarDate } from '@/lib/trips'
import { getTr } from '@/i18n/server'

/** A signed-in pilgrim fills the empty details of someone on their own booking. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) return Response.json({ ok: false, error: 'signed_out' }, { status: 401 })
  let body: { pilgrimId?: unknown; fields?: Record<string, unknown> }
  try { body = await request.json() } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const fields: Partial<Record<Fillable, string>> = {}
  for (const k of FILLABLE) { const v = body.fields?.[k]; if (typeof v === 'string') fields[k] = v.slice(0, 80) }
  const { t } = await getTr()
  const result = await completePilgrim(db, bookingId, String(body.pilgrimId ?? ''), fields, qatarDate(new Date()), t)
  return Response.json(result, { status: result.ok ? 200 : 404, headers: { 'Cache-Control': 'no-store' } })
}
