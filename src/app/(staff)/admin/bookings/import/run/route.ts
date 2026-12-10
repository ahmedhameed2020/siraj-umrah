import { getDb } from '@/lib/env'
import { importBookings } from '@/lib/importBookings'
import { readTable } from '@/lib/importList'
import type { Service } from '@/lib/rules'
import { getStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

const SERVICES: Service[] = ['trip', 'trip_visa', 'visa_only']

/** Books the list the page previewed. The cells are read again here, so what is saved never depends on the browser. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return Response.json({ ok: false, error: 'signed_out' }, { status: 401 })
  if (!['admin', 'booking'].includes(staff.role)) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 })
  let body: { tripId?: string; service?: string; cells?: unknown; lines?: unknown }
  try { body = await request.json() } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const cells = Array.isArray(body.cells) ? (body.cells as unknown[]).slice(0, 1001).map((r) => (Array.isArray(r) ? r.slice(0, 40).map((c) => String(c ?? '').slice(0, 200)) : [])) : []
  const service = SERVICES.find((s) => s === body.service)
  if (!service || !cells.length) return Response.json({ ok: false, error: 'invalid' }, { status: 400 })
  const read = readTable(cells, qatarDate(new Date()))
  if ('error' in read) return Response.json({ ok: false, error: 'invalid', message: read.error }, { status: 400 })
  // Only the rows the staff member left ticked in the preview.
  const lines = Array.isArray(body.lines) ? new Set((body.lines as unknown[]).map(Number)) : null
  const rows = lines ? read.rows.filter((r) => lines.has(r.line)) : read.rows
  const result = await importBookings(db, { tripId: String(body.tripId ?? ''), service, rows }, staff.id, new Date())
  return Response.json(result, { status: result.ok ? 200 : 409, headers: { 'Cache-Control': 'no-store' } })
}
