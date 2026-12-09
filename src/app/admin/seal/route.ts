import { getDb, getEnv } from '@/lib/env'
import { MAX_SEAL_BYTES, removeSeal, saveSeal, type SealKind } from '@/lib/seal'
import { getStaff } from '@/lib/session'

/** The owner uploads or removes the office signature or stamp. */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return Response.json({ ok: false, error: 'invalid' }, { status: 403 })
  const db = await getDb()
  const staff = await getStaff(db)
  if (!staff || staff.must_change || staff.role !== 'admin') return Response.json({ ok: false, error: 'invalid' }, { status: 403 })
  let form: FormData
  try { form = await request.formData().catch(() => new FormData()) } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const kind = String(form.get('kind') ?? '') as SealKind
  const bucket = (await getEnv()).DOCS
  if (form.get('remove')) {
    await removeSeal(db, bucket, kind, staff.id)
    return new Response(null, { status: 303, headers: { Location: new URL('/admin/settings?s=identity&done=removed', request.url).toString() } })
  }
  const file = form.get('file')
  if (!(file instanceof Blob)) return Response.json({ ok: false, error: 'bad_file' }, { status: 415 })
  if (file.size > MAX_SEAL_BYTES) return Response.json({ ok: false, error: 'too_large' }, { status: 413 })
  const result = await saveSeal(db, bucket, kind, new Uint8Array(await file.arrayBuffer()), staff.id)
  return Response.json(result, { status: result.ok ? 200 : 400 })
}
