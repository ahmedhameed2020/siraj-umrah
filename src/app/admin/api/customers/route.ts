import { IMPORT_CHUNK, importContacts, type ImportRow } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { getStaff } from '@/lib/session'

/**
 * Customer import, in chunks the page sends one after another: { rows, dryRun, startRow, fileName }.
 * The file is read on the staff member's device; only the parsed rows come here. Admin and booking staff only.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' } })

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).host !== new URL(request.url).host) return json({ error: 'forbidden' }, 403)
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return json({ error: 'signed_out' }, 401)
  if (staff.role === 'supervisor') return json({ error: 'forbidden' }, 403)
  const body = await request.json().catch(() => null) as { rows?: unknown; dryRun?: unknown; startRow?: unknown; fileName?: unknown } | null
  if (!body || !Array.isArray(body.rows) || body.rows.length > IMPORT_CHUNK * 2) return json({ error: 'invalid' }, 400)
  const rows: ImportRow[] = body.rows.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>
    const s = (k: string) => (o[k] == null ? undefined : String(o[k]).slice(0, 600))
    return { phone: s('phone') ?? '', name: s('name'), label: s('label'), note: s('note'), last_message: s('last_message') }
  })
  const report = await importContacts(db, rows, staff.id, {
    dryRun: body.dryRun === true, startRow: Number(body.startRow) || 1, fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
  })
  return json(report)
}
