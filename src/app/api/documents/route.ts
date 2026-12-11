import { afterResponse } from '@/lib/env'
import { noticeMark, pushNewNotices } from '@/lib/staffPush'
import { MAX_DOCUMENT_BYTES, saveDocument, savePilgrimDocument, type DocumentKind } from '@/lib/documents'
import { getPilgrimBooking, signingKey } from '@/lib/session'
import { getDb, getEnv } from '@/lib/env'
import { DOCUMENT_CODE_LIMITS, rateLimit } from '@/lib/guard'

const STATUS = { not_found: 404, wrong_code: 403, locked: 429, bad_file: 415, too_large: 413, invalid: 400 } as const

export async function POST(request: Request) {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_DOCUMENT_BYTES + 64_000) return Response.json({ ok: false, error: 'too_large' }, { status: 413 })
  let form: FormData
  try { form = await request.formData().catch(() => new FormData()) } catch { return Response.json({ ok: false, error: 'invalid' }, { status: 400 }) }
  const file = form.get('file')
  if (!(file instanceof Blob)) return Response.json({ ok: false, error: 'bad_file' }, { status: 415 })
  if (file.size > MAX_DOCUMENT_BYTES) return Response.json({ ok: false, error: 'too_large' }, { status: 413 })

  const text = (name: string) => String(form.get(name) ?? '')
  const db = await getDb()
  const bucket = (await getEnv()).DOCS
  const upload = { bookingId: text('bookingId'), pilgrimId: text('pilgrimId'), kind: text('kind') as DocumentKind, bytes: new Uint8Array(await file.arrayBuffer()) }
  // A device already signed in to this booking needs no code; otherwise the access code proves ownership.
  const signedIn = !text('accessCode') && (await getPilgrimBooking(db)) === upload.bookingId
  const mark = noticeMark()
  let result
  if (signedIn) result = await savePilgrimDocument(db, bucket, upload)
  else {
    // Each device gets only a few wrong codes, on top of the booking's own lock, so codes cannot be guessed in bulk.
    const now = new Date()
    const key = await signingKey(db)
    const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
    if (!(await rateLimit(db, 'documents', visitor, key, now, DOCUMENT_CODE_LIMITS, false)).ok) return Response.json({ ok: false, error: 'locked' }, { status: 429, headers: { 'Cache-Control': 'no-store' } })
    result = await saveDocument(db, bucket, { ...upload, accessCode: text('accessCode') }, now)
    if (!result.ok && result.error === 'wrong_code') await rateLimit(db, 'documents', visitor, key, now, DOCUMENT_CODE_LIMITS)
  }
  if (result.ok) await afterResponse(pushNewNotices(db, [upload.bookingId], mark))
  return Response.json(result.ok ? { ok: true } : result, { status: result.ok ? 201 : STATUS[result.error], headers: { 'Cache-Control': 'no-store' } })
}
