import { afterResponse } from '@/lib/env'
import { noticeMark, pushNewNotices } from '@/lib/staffPush'
import { getDb } from '@/lib/env'
import { REGISTER_LIMITS, checkFormToken, forgiveHit, rateLimit } from '@/lib/guard'
import { createBooking, type RegistrationInput } from '@/lib/registration'
import { cookieLocale, getLocale } from '@/i18n/locale'
import { getStaff, signedInWithPhone, signingKey, startPilgrimSession } from '@/lib/session'
import { phoneKey } from '@/lib/portal'

const MAX_BODY_BYTES = 64_000
const STATUS = { invalid: 422, trip_closed: 409, trip_full: 409, duplicate_passport: 409 } as const
/** Sent instead of a booking when the request does not look like a person using the form. */
export type Blocked = { ok: false; error: 'blocked'; reason: 'rate' | 'reload' | 'retry'; retryMinutes?: number }
const blocked = (status: number, body: Omit<Blocked, 'ok' | 'error'>) =>
  Response.json({ ok: false, error: 'blocked', ...body } satisfies Blocked, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return Response.json({ ok: false, error: 'invalid', fields: {} }, { status: 413 })
  let input: RegistrationInput & { guard?: string; website?: string }
  try {
    input = JSON.parse(text)
    if (!input || typeof input !== 'object' || !input.lead || typeof input.lead !== 'object') throw new Error('shape')
    if (input.companions !== undefined && !Array.isArray(input.companions)) throw new Error('shape')
  } catch {
    return Response.json({ ok: false, error: 'invalid', fields: {} }, { status: 400 })
  }
  const db = await getDb()
  const now = new Date()
  // Staff entering walk-in pilgrims from the office are not limited.
  const staff = await getStaff(db)
  const key = await signingKey(db)
  const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
  if (!staff) {
    // A field people never see: only a script fills it in.
    if (input.website) return blocked(400, { reason: 'reload' })
    const token = await checkFormToken(input.guard, key, now)
    if (token === 'too_fast') return blocked(429, { reason: 'retry' })
    if (token !== 'ok') return blocked(400, { reason: 'reload' })
    const allowed = await rateLimit(db, 'register', visitor, key, now, REGISTER_LIMITS)
    if (!allowed.ok) return blocked(429, { reason: 'rate', retryMinutes: allowed.retryMinutes })
  }
  const mark = noticeMark(now)
  // The pilgrim's language goes with the booking; a walk-in typed at the office stays Arabic unless the form chose one.
  // The lead phone's «ادعُ أهلك» credit comes off by itself only for a pilgrim signed in with that phone, or for a
  // booking the office types in itself (staff are the ones checking who is in front of them).
  const leadPhone = phoneKey(typeof input.lead.phone === 'string' ? input.lead.phone : '')
  const creditKey = staff || (await signedInWithPhone(db, leadPhone)) ? leadPhone : undefined
  const result = await createBooking(db, input, now, { lang: staff ? (await cookieLocale()) ?? 'ar' : await getLocale(), creditKey })
  if (result.ok) {
    await afterResponse(pushNewNotices(db, [result.bookingId], mark, now))
    // A booking typed in at the office does not sign the staff member's browser in as the pilgrim.
    if (!staff) await startPilgrimSession(db, result.bookingId, null, undefined, typeof input.lead.phone === 'string' ? input.lead.phone : '', { typed: true })
  }
  // Only bookings made count against the device: a refused one gives its hit back.
  if (!staff && !result.ok) await forgiveHit(db, 'register', visitor, key, now)
  return Response.json(result, { status: result.ok ? 201 : STATUS[result.error], headers: { 'Cache-Control': 'no-store' } })
}
