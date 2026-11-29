import { getDb } from '@/lib/env'
import { pilgrimLogin } from '@/lib/portal'
import { endPilgrimSession, startPilgrimSession } from '@/lib/session'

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
  const form = await request.formData()
  const db = await getDb()
  const result = await pilgrimLogin(db, String(form.get('id') ?? ''), String(form.get('code') ?? ''), new Date())
  if (!result.ok) return to(`/login?error=${result.error}`)
  await startPilgrimSession(db, result.bookingId)
  return to('/portal')
}
