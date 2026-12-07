import { MAX_DOCUMENT_BYTES, saveDocumentAsStaff, type DocumentKind } from '@/lib/documents'
import { getDb, getEnv } from '@/lib/env'
import { getStaff } from '@/lib/session'

const STATUS = { not_found: 404, wrong_code: 403, locked: 429, bad_file: 415, too_large: 413, invalid: 400 } as const

/** Staff attach a document for a pilgrim. Signed-in editors only; refused from other sites. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return Response.json({ ok: false, error: 'invalid' }, { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change || staff.role === 'supervisor') return Response.json({ ok: false, error: 'not_found' }, { status: 403 })
  let form: FormData
  try { form = await request.formData().catch(() => new FormData()) } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const file = form.get('file')
  if (!(file instanceof Blob)) return Response.json({ ok: false, error: 'bad_file' }, { status: 415 })
  if (file.size > MAX_DOCUMENT_BYTES) return Response.json({ ok: false, error: 'too_large' }, { status: 413 })
  const result = await saveDocumentAsStaff(db, (await getEnv()).DOCS, {
    pilgrimId: String(form.get('pilgrimId') ?? ''), kind: String(form.get('kind') ?? '') as DocumentKind, bytes: new Uint8Array(await file.arrayBuffer()),
  }, staff.id)
  return Response.json(result.ok ? { ok: true } : { ok: false, error: result.error }, { status: result.ok ? 201 : STATUS[result.error], headers: { 'Cache-Control': 'no-store' } })
}
