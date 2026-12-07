import { getDb } from '@/lib/env'
import { pilgrimLogin } from '@/lib/portal'
import { LOGIN_LIMITS, rateLimit } from '@/lib/guard'
import { endPilgrimSession, signingKey, startPilgrimSession } from '@/lib/session'

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const to = (path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString() } })
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response('Forbidden', { status: 403 })
  const { action } = await params
  if (action === 'logout') {
    await endPilgrimSession()
    return to('/login')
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
