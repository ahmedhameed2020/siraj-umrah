import { checkCoupon } from '@/lib/discounts'
import { getDb } from '@/lib/env'
import { COUPON_LIMITS, rateLimit } from '@/lib/guard'
import { signingKey } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

/**
 * The registration form asks whether a code works before the pilgrim confirms. The booking itself checks again
 * and decides; this only shows the pilgrim what to expect. Every refusal reads the same, and only wrong codes
 * count against the device's limit.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { tripId?: unknown; code?: unknown; phone?: unknown; total?: unknown } | null
  if (!body || typeof body.code !== 'string' || typeof body.tripId !== 'string') return json({ ok: false }, 400)
  const db = await getDb()
  const now = new Date()
  const key = await signingKey(db)
  const visitor = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const allowed = await rateLimit(db, 'coupon', visitor, key, now, COUPON_LIMITS, false)
  if (!allowed.ok) return json({ ok: false, blocked: true, retryMinutes: allowed.retryMinutes }, 429)
  const total = typeof body.total === 'number' && Number.isFinite(body.total) ? Math.max(0, Math.round(body.total)) : null
  const r = await checkCoupon(db, body.code.slice(0, 40), { tripId: body.tripId, phone: typeof body.phone === 'string' ? body.phone : null, total, today: qatarDate(now) })
  if (!r.ok) {
    await rateLimit(db, 'coupon', visitor, key, now, COUPON_LIMITS)
    return json({ ok: false })
  }
  return json({ ok: true, code: r.coupon.code, amount: r.amount, from: r.coupon.kind === 'referral' ? r.coupon.referrer_name ?? '' : undefined })
}
