import { MAX_CLAIM_BYTES, createClaim, pushClaim, type ClaimError } from '@/lib/claims'
import { afterResponse, getDb, getEnv } from '@/lib/env'
import { rateLimit, type Limit } from '@/lib/guard'
import { toAsciiDigits } from '@/lib/rules'
import { getPilgrimBooking, signingKey } from '@/lib/session'

/** Receipts one booking may send in a day: a few retries and a second instalment, not a flood of files. */
const RECEIPT_LIMITS: Limit[] = [{ minutes: 24 * 60, max: 10 }]
const STATUS: Record<ClaimError | 'signed_out' | 'limit' | 'forbidden', number> = {
  not_found: 404, closed: 409, bad_file: 415, too_large: 413, invalid: 400, signed_out: 401, limit: 429, forbidden: 403,
}

/**
 * The signed-in pilgrim's transfer receipt (ADR-010), from the form on /pay. Without page script the form posts here
 * and is sent back to /pay with the outcome; with script it asks for JSON (Accept: application/json) to show progress.
 */
export async function POST(request: Request) {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json')
  const answer = (outcome: { ok: true } | { ok: false; error: keyof typeof STATUS }) => {
    if (wantsJson) return Response.json(outcome, { status: outcome.ok ? 201 : STATUS[outcome.error], headers: { 'Cache-Control': 'no-store' } })
    const back = outcome.ok ? '/pay?sent=1' : outcome.error === 'signed_out' ? '/login' : `/pay?error=${outcome.error}#receipt`
    return new Response(null, { status: 303, headers: { Location: new URL(back, request.url).toString(), 'Cache-Control': 'no-store' } })
  }

  // A form on another site must not be able to post with a signed-in pilgrim's browser.
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return answer({ ok: false, error: 'forbidden' })
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_CLAIM_BYTES + 64_000) return answer({ ok: false, error: 'too_large' })

  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  if (!bookingId) return answer({ ok: false, error: 'signed_out' })

  let form: FormData
  try { form = await request.formData() } catch { return answer({ ok: false, error: 'invalid' }) }
  const file = form.get('file')
  if (!(file instanceof Blob) || !file.size) return answer({ ok: false, error: 'bad_file' })
  if (file.size > MAX_CLAIM_BYTES) return answer({ ok: false, error: 'too_large' })
  const rawAmount = toAsciiDigits(String(form.get('amount') ?? '')).replace(/[,\s]/g, '')
  const amount = rawAmount ? Number(rawAmount) : null
  if (amount !== null && !Number.isInteger(amount)) return answer({ ok: false, error: 'invalid' })

  const now = new Date()
  const key = await signingKey(db)
  if (!(await rateLimit(db, 'receipt', bookingId, key, now, RECEIPT_LIMITS, false)).ok) return answer({ ok: false, error: 'limit' })
  const result = await createClaim(db, (await getEnv()).DOCS, bookingId, new Uint8Array(await file.arrayBuffer()), file.type, amount, String(form.get('note') ?? ''), now)
  if (!result.ok) return answer(result)
  await rateLimit(db, 'receipt', bookingId, key, now, RECEIPT_LIMITS)
  await afterResponse(pushClaim(db, result.id))
  return answer({ ok: true })
}
