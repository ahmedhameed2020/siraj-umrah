import { afterResponse } from '@/lib/env'
import { noticeMark, pushNewNotices } from '@/lib/staffPush'
import { getDb } from '@/lib/env'
import { loginPilgrimId, pilgrimLogin } from '@/lib/portal'
import { LOGIN_LIMITS, forgiveHit, rateLimit } from '@/lib/guard'
import { endPilgrimSession, getPilgrimBooking, getPilgrimSession, signingKey, startPilgrimSession } from '@/lib/session'
import { saveQuote, withdrawConsent } from '@/lib/quotes'
import { closeByPilgrim, openAlertId, pushLost, reportLost, setGate } from '@/lib/lost'
import type { Limit } from '@/lib/guard'
import { cookieLocale } from '@/i18n/locale'
import { setBookingLang } from '@/lib/lang'
import { acceptContract } from '@/lib/contracts'
import { removeSubscription } from '@/lib/push'

/** Ten «تُهت؟» presses an hour per booking: enough to resend a position, not enough to flood every phone. */
const LOST_LIMITS: Limit[] = [{ minutes: 60, max: 10 }]

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const to = (path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString() } })
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const { action } = await params
  if (action === 'logout') {
    // The phone's push subscription goes with the session, so the trip's notices stop reaching a phone signed out of it.
    const form = await request.formData().catch(() => new FormData())
    const endpoint = String(form.get('endpoint') ?? '')
    if (endpoint && endpoint.length <= 1000) {
      const db = await getDb()
      const bookingId = await getPilgrimBooking(db)
      if (bookingId) await removeSubscription(db, bookingId, endpoint)
    }
    await endPilgrimSession()
    return to('/login')
  }
  if (action === 'quote' || action === 'quote-withdraw') {
    const db = await getDb()
    const bookingId = await getPilgrimBooking(db)
    if (!bookingId) return to('/login')
    if (action === 'quote-withdraw') {
      await withdrawConsent(db, bookingId, new Date())
      return to('/portal?quote=withdrawn#quote')
    }
    const form = await request.formData().catch(() => new FormData())
    const mark = noticeMark()
    const r = await saveQuote(db, bookingId, { rating: Number(form.get('rating')), text: String(form.get('text') ?? ''), consent: form.get('consent') === '1' }, new Date())
    if (r.ok) await afterResponse(pushNewNotices(db, [bookingId], mark))
    return to(`/portal?quote=${r.ok ? 'saved' : r.error}#quote`)
  }
  if (action === 'contract-accept') {
    // «أوافق على العقد»: anyone signed in to the booking may agree for a traveller on it (families share one phone).
    const db = await getDb()
    const session = await getPilgrimSession(db)
    if (!session) return to('/login')
    const form = await request.formData().catch(() => new FormData())
    const pilgrimId = String(form.get('pilgrimId') ?? '')
    const ok = /^[\w-]{8,64}$/.test(pilgrimId) && await acceptContract(db, session.bookingId, pilgrimId, session.pilgrimId, new Date())
    return to(ok ? `/portal/contract/${encodeURIComponent(pilgrimId)}?done=1` : '/portal/wallet#papers')
  }
  if (action === 'lost' || action === 'lost-gate' || action === 'lost-ok') {
    // «تُهت؟» (ADR-009): a pressed report to the bus supervisor; every step is a plain post and a redirect.
    const db = await getDb()
    const session = await getPilgrimSession(db)
    if (!session) return to('/login')
    const bookingId = session.bookingId
    const form = await request.formData().catch(() => new FormData())
    const now = new Date()
    if (action === 'lost-ok') {
      await closeByPilgrim(db, bookingId, now)
      return to('/portal?lost=closed')
    }
    if (action === 'lost-gate') {
      const ok = await setGate(db, bookingId, String(form.get('gate') ?? '').trim(), now)
      if (!ok) return to('/portal/lost?error=gate')
      // The gate is always saved; the phones are told again only within the same hourly limit as reports.
      const openId = await openAlertId(db, bookingId)
      if (openId && (await rateLimit(db, 'lost', bookingId, await signingKey(db), now, LOST_LIMITS)).ok) await afterResponse(pushLost(db, openId, now))
      return to('/portal/lost?gate=1')
    }
    if (!(await rateLimit(db, 'lost', bookingId, await signingKey(db), now, LOST_LIMITS)).ok) return to('/portal/lost?error=limit')
    // A number the phone did not give, or gave garbled, is simply left out.
    const num = (name: string) => {
      const raw = String(form.get(name) ?? '').trim()
      if (!raw) return undefined
      const n = Number(raw)
      return Number.isFinite(n) ? n : undefined
    }
    // Unless the form names someone else on the booking, the lost one is whoever signed in on this phone.
    const pilgrimId = String(form.get('pilgrimId') ?? '').trim() || session.pilgrimId || undefined
    const at = { lat: num('lat'), lng: num('lng'), accuracy: num('accuracy') }
    const coords = at.lat !== undefined && at.lng !== undefined ? { lat: at.lat, lng: at.lng, ...(at.accuracy !== undefined ? { accuracy: at.accuracy } : {}) } : {}
    let r = await reportLost(db, bookingId, { pilgrimId, ...coords }, now)
    // A position out of range must not stop the report itself: send it again without one.
    if (!r.ok && r.error === 'invalid' && 'lat' in coords) r = await reportLost(db, bookingId, { pilgrimId }, now)
    if (!r.ok) return to(`/portal/lost?error=${r.error}`)
    await afterResponse(pushLost(db, r.id, now))
    return to('/portal/lost?sent=1')
  }
  if (action !== 'login') return new Response('Not found', { status: 404 })
  const form = await request.formData().catch(() => new FormData())
  const db = await getDb()
  const now = new Date()
  const key = await signingKey(db)
  const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
  // Every attempt is counted before it is checked, so a burst cannot share one count; a right one is forgiven after.
  if (!(await rateLimit(db, 'login', visitor, key, now, LOGIN_LIMITS)).ok) return to('/login?error=locked')
  const idNumber = String(form.get('id') ?? '')
  const phone = String(form.get('phone') ?? '')
  const result = await pilgrimLogin(db, idNumber, phone, now)
  if (!result.ok) return to(`/login?error=${result.error}`)
  await forgiveHit(db, 'login', visitor, key, now)
  // The ID number typed tells which traveller is holding this phone: the portal greets and serves them first.
  await startPilgrimSession(db, result.bookingId, await loginPilgrimId(db, result.bookingId, idNumber), idNumber, phone)
  // A language chosen on this device (the switcher on /login) becomes the booking's; with none, the booking's own wins.
  const chosen = await cookieLocale()
  if (chosen) await setBookingLang(db, result.bookingId, chosen)
  return to('/portal')
}
