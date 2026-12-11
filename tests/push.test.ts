import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { PUSH_TEMPLATES, canSendPush, getVapid, pushRecipients, saveSubscription, sendToTrip, type PushSub } from '@/lib/push'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
let db: Db
let admin: { id: string; name: string; role: 'admin'; must_change: number }
let bookingId: string
let tripId: string

// A real browser subscription key pair, made here: the server encrypts to its public half.
async function fakeSub(endpoint: string): Promise<PushSub> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = { id: a.id, name: 'المدير', role: 'admin', must_change: 0 }
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  tripId = (await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', bookingId))!.trip_id
})

describe('VAPID keys', () => {
  test('made once on first use and then reused', async () => {
    const a = await getVapid(db)
    const b = await getVapid(db)
    expect(a).toEqual(b)
    expect(Buffer.from(a.publicKey, 'base64url')).toHaveLength(65)
    expect(Buffer.from(a.privateKey, 'base64url')).toHaveLength(32)
  })
})

describe('saving a subscription', () => {
  test('keeps one row per endpoint and ties it to the booking when signed in', async () => {
    const sub = await fakeSub('https://fcm.googleapis.com/fcm/send/a')
    expect(await saveSubscription(db, sub, null, NOW)).toBe(true)
    expect(await saveSubscription(db, sub, bookingId, NOW)).toBe(true)
    const rows = await db.all<{ booking_id: string | null }>('SELECT booking_id FROM push_subscriptions')
    expect(rows).toEqual([{ booking_id: bookingId }])
  })

  test('refuses an endpoint that is not https, or missing keys', async () => {
    const sub = await fakeSub('http://push.example.com/a')
    expect(await saveSubscription(db, sub, null, NOW)).toBe(false)
    expect(await saveSubscription(db, { endpoint: 'https://x.example/a', keys: { p256dh: '', auth: '' } }, null, NOW)).toBe(false)
  })
})

describe('sending to a trip', () => {
  test('only live bookings of that trip receive it', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/live'), bookingId, NOW)
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/anon'), null, NOW)
    expect((await pushRecipients(db, tripId)).map((r) => r.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/live'])
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", bookingId)
    expect(await pushRecipients(db, tripId)).toEqual([])
  })

  test('sends an encrypted message, drops a gone subscription, and logs the send', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/ok'), bookingId, NOW)
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/gone'), bookingId, NOW)
    const calls: { url: string; init: RequestInit }[] = []
    const fetcher = async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(null, { status: url.endsWith('/gone') ? 410 : 201 })
    }
    const result = await sendToTrip(db, admin, { tripId, ...PUSH_TEMPLATES.miqat }, NOW, fetcher)
    expect(result).toEqual({ sent: 1, failed: 0, gone: 1 })
    expect(calls).toHaveLength(2)
    expect(new Headers(calls[0].init.headers).get('content-encoding')).toBe('aes128gcm')
    expect(String(new Headers(calls[0].init.headers).get('authorization'))).toMatch(/^vapid t=/)
    expect(await db.all('SELECT endpoint FROM push_subscriptions')).toEqual([{ endpoint: 'https://fcm.googleapis.com/fcm/send/ok' }])
    expect(await db.first('SELECT kind, sent, failed FROM push_log')).toEqual({ kind: 'miqat', sent: 1, failed: 0 })
  })

  test('the templates open the right page and stay short', () => {
    expect(PUSH_TEMPLATES.night_before.url).toBe('/guide#ready')
    expect(PUSH_TEMPLATES.miqat.url).toBe('/guide/umrah')
    for (const t of Object.values(PUSH_TEMPLATES)) expect(t.body.length).toBeLessThan(180)
  })
})

describe('who may send what', () => {
  const trip = { depart_date: '2026-12-18', return_date: '2026-12-28' }
  test('the owner and booking staff send any message to any trip', () => {
    expect(canSendPush('admin', 'custom', trip, '2026-12-01')).toBe(true)
    expect(canSendPush('booking', 'custom', trip, '2026-12-01')).toBe(true)
  })
  test('a supervisor sends only the ready-made reminders, and only around the trip', () => {
    expect(canSendPush('supervisor', 'custom', trip, '2026-12-19')).toBe(false)
    expect(canSendPush('supervisor', 'miqat', trip, '2026-12-01')).toBe(false)
    expect(canSendPush('supervisor', 'miqat', trip, '2026-12-16')).toBe(true)
    expect(canSendPush('supervisor', 'night_before', trip, '2026-12-17')).toBe(true)
    expect(canSendPush('supervisor', 'miqat', trip, '2026-12-28')).toBe(true)
    expect(canSendPush('supervisor', 'miqat', trip, '2026-12-29')).toBe(false)
  })
})

describe('test notification and turning off (مساعدة ← الإعدادات)', () => {
  test('a test goes only to this booking’s own subscription; turning off forgets it', async () => {
    const db = createDb(await migratedD1())
    const r = await createBooking(db, registration(), new Date('2026-12-01T10:00:00Z'))
    if (!r.ok) throw new Error(r.error)
    const { sendTestPush, removeSubscription, saveSubscription } = await import('@/lib/push')
    const sub = await fakeSub('https://fcm.googleapis.com/fcm/send/me')
    expect(await saveSubscription(db, sub, r.bookingId, new Date())).toBe(true)
    const sent: string[] = []
    const fetcher = async (u: string) => { sent.push(u); return new Response(null, { status: 201 }) }
    expect(await sendTestPush(db, r.bookingId, sub.endpoint, fetcher)).toBe('sent')
    expect(sent).toEqual([sub.endpoint])
    expect(await sendTestPush(db, 'another-booking', sub.endpoint, fetcher)).toBe('missing')
    expect(await removeSubscription(db, 'another-booking', sub.endpoint)).toBe(false)
    expect(await removeSubscription(db, r.bookingId, sub.endpoint)).toBe(true)
    expect(await sendTestPush(db, r.bookingId, sub.endpoint, fetcher)).toBe('missing')
  })
})
