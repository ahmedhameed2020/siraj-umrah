import { MAX_DOCUMENT_BYTES, saveDocumentAsStaff } from '@/lib/documents'
import { getDb, getEnv } from '@/lib/env'
import { featureState } from '@/lib/features'
import { can } from '@/lib/permissions'
import { getStaff } from '@/lib/session'
import { applySync, planSync } from '@/lib/visaSync'
import { extensionSummary, extensionBooking, extensionForm, extensionPilgrims, extensionTrips } from '@/lib/visaForm'

/**
 * Read-only data for the «سراج الحرمين» Chrome extension, which fills the Saudi e-visa form on ksavisa.sa.
 * Signed-in staff who may submit visas only. Nothing here changes anything.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } })

export async function GET(request: Request) {
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return json({ error: 'signed_out' }, 401)
  if (!(await featureState(db)).visaCentre) return json({ error: 'visa_centre_off' }, 403)
  if (!(await can(db, staff, 'visa.submit'))) return json({ error: 'forbidden' }, 403)
  const url = new URL(request.url)
  const pilgrim = url.searchParams.get('pilgrim')
  if (pilgrim) {
    const form = await extensionForm(db, pilgrim)
    return form ? json({ staff: staff.name, form }) : json({ error: 'not_found' }, 404)
  }
  if (url.searchParams.get('summary')) return json({ staff: staff.name, trips: await extensionSummary(db) })
  const booking = url.searchParams.get('booking')
  if (booking) return json({ staff: staff.name, pilgrims: await extensionBooking(db, booking) })
  const trip = url.searchParams.get('trip')
  if (trip) return json({ staff: staff.name, pilgrims: await extensionPilgrims(db, trip) })
  return json({ staff: staff.name, trips: await extensionTrips(db) })
}

/**
 * The extension's writes: compare the portal's lists with the platform (plan), apply what staff approved
 * (apply), and attach an issued visa's file. Only from the extension (its own header, which a web page
 * cannot send without the browser asking this site first) or this site itself.
 */
export async function POST(request: Request) {
  const origin = request.headers.get('origin') ?? ''
  const fromHere = origin && new URL(origin).host === new URL(request.url).host
  if (request.headers.get('x-siraj-extension') !== '1' || !(fromHere || origin.startsWith('chrome-extension://'))) return json({ error: 'forbidden' }, 403)
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change) return json({ error: 'signed_out' }, 401)
  if (!(await featureState(db)).visaCentre) return json({ error: 'visa_centre_off' }, 403)
  if (!(await can(db, staff, 'visa.submit'))) return json({ error: 'forbidden' }, 403)

  if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
    if (!(await can(db, staff, 'visa.verify'))) return json({ error: 'forbidden' }, 403)
    const form = await request.formData().catch(() => new FormData())
    const file = form.get('file')
    if (!(file instanceof Blob) || file.size > MAX_DOCUMENT_BYTES) return json({ error: 'bad_file' }, 415)
    const saved = await saveDocumentAsStaff(db, (await getEnv()).DOCS, { pilgrimId: String(form.get('pilgrimId') ?? ''), kind: 'visa', bytes: new Uint8Array(await file.arrayBuffer()) }, staff.id)
    return json(saved.ok ? { ok: true } : { ok: false, error: saved.error }, saved.ok ? 201 : 400)
  }

  const body = (await request.json().catch(() => null)) as { op?: string; applications?: unknown; visas?: unknown; items?: unknown } | null
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((v) => v && typeof v === 'object').slice(0, 500) : [])
  if (body?.op === 'plan') return json({ proposals: await planSync(db, { applications: list(body.applications), visas: list(body.visas) }) })
  if (body?.op === 'apply') return json({ results: await applySync(db, staff, list(body.items) as Parameters<typeof applySync>[2], new Date()) })
  return json({ error: 'invalid' }, 400)
}
