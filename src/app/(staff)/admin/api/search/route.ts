import { searchAll, statusLabel } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dayMonth } from '@/lib/format'
import { getStaff } from '@/lib/session'

/**
 * The search-and-commands box (Ctrl+K): the same search as /admin/search, as a short list for the box to show.
 * Money is sent to admins only, as on the search page.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' } })

export async function GET(request: Request) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return json({ error: 'signed_out' }, 401)
  const q = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 80)
  const hits = await searchAll(db, q)
  const fin = staff.role === 'admin'
  return json({
    hits: hits.slice(0, 8).map((b) => ({
      id: b.id, number: b.number, name: b.lead_name, phone: b.lead_phone, people: b.people_count,
      status: b.status, statusText: b.status === 'pending' && b.paid > 0 ? 'دفع عربونًا' : statusLabel(b.status),
      trip: `${b.trip_name} · ${dayMonth(b.depart_date)}`,
      due: fin && b.amount != null && ['pending', 'review', 'paid'].includes(b.status) ? Math.max(0, b.amount - b.net) : null,
    })),
    more: hits.length > 8,
  })
}
