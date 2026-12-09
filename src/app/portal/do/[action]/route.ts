import { afterResponse } from '@/lib/env'
import { noticeMark, pushNewNotices } from '@/lib/staffPush'
import { getDb } from '@/lib/env'
import { pilgrimLogin } from '@/lib/portal'
import { LOGIN_LIMITS, rateLimit } from '@/lib/guard'
import { endPilgrimSession, getPilgrimBooking, signingKey, startPilgrimSession } from '@/lib/session'
import { saveQuote, withdrawConsent } from '@/lib/quotes'

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const to = (path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString() } })
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const { action } = await params
  if (action === 'logout') {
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
  if (action !== 'login') return new Response('Not found', { status: 404 })
  const form = await request.formData().catch(() => new FormData())
  const db = await getDb()
  const now = new Date()
  const key = await signingKey(db)
  const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
  if (!(await rateLimit(db, 'login', visitor, key, now, LOGIN_LIMITS, false)).ok) return to('/login?error=locked')
  const result = await pilgrimLogin(db, String(form.get('id') ?? ''), String(form.get('phone') ?? ''), now)
  if (!result.ok) { await rateLimit(db, 'login', visitor, key, now, LOGIN_LIMITS); return to(`/login?error=${result.error}`) }
  await startPilgrimSession(db, result.bookingId)
  return to('/portal')
}
