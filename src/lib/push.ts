import type { Role } from './auth'
import { buildPushPayload } from '@block65/webcrypto-web-push'
import type { Db } from '@/lib/db'

/**
 * Web push to pilgrims who installed the site as an app. The VAPID key pair is made on first use and kept in
 * settings (the staff-only database), so there is no secret to set by hand. Sending is staff-only.
 */

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } }
export type Vapid = { publicKey: string; privateKey: string }
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>

const SUBJECT = 'https://sirajumrah.com'
const LIVE = "('pending', 'review', 'paid')"
const b64url = (bytes: ArrayBuffer | Uint8Array) => {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function getVapid(db: Db): Promise<Vapid> {
  const read = async () => {
    const rows = await db.all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key IN ('push_vapid_public', 'push_vapid_private')")
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    return m.push_vapid_public && m.push_vapid_private ? { publicKey: m.push_vapid_public, privateKey: m.push_vapid_private } : null
  }
  const have = await read()
  if (have) return have
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const pub = b64url(await crypto.subtle.exportKey('raw', kp.publicKey))
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey
  // Two requests at once must agree on one pair: insert only if absent, then read what won.
  await db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('push_vapid_public', ?)", pub)
  await db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('push_vapid_private', ?)", jwk.d!)
  return (await read())!
}

const B64URL = /^[A-Za-z0-9_-]+$/

/** The subscription's keys if it looks like one a browser made (an https endpoint and two short base64url keys), else null. */
export function validSubscription(sub: PushSub): { endpoint: string; p256dh: string; auth: string } | null {
  let url: URL
  try { url = new URL(sub?.endpoint) } catch { return null }
  const { p256dh, auth } = sub.keys ?? ({} as PushSub['keys'])
  if (url.protocol !== 'https:' || sub.endpoint.length > 1000) return null
  if (!p256dh || !auth || !B64URL.test(p256dh) || !B64URL.test(auth) || p256dh.length > 200 || auth.length > 100) return null
  return { endpoint: sub.endpoint, p256dh, auth }
}

export async function saveSubscription(db: Db, sub: PushSub, bookingId: string | null, now: Date): Promise<boolean> {
  const ok = validSubscription(sub)
  if (!ok) return false
  const { p256dh, auth } = ok
  const at = now.toISOString()
  await db.run(
    `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, booking_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
       booking_id = COALESCE(excluded.booking_id, push_subscriptions.booking_id), updated_at = excluded.updated_at`,
    crypto.randomUUID(), sub.endpoint, p256dh, auth, bookingId, at, at)
  return true
}

export async function pushRecipients(db: Db, tripId: string) {
  return db.all<{ id: string; endpoint: string; p256dh: string; auth: string }>(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN bookings b ON b.id = s.booking_id
     WHERE b.trip_id = ? AND b.status IN ${LIVE} AND s.staff_id IS NULL ORDER BY s.created_at`, tripId)
}

export const PUSH_TEMPLATES = {
  night_before: { kind: 'night_before', title: 'رحلتك غدًا بإذن الله', body: 'نلتقي غدًا في مقر الحملة. راجع قائمة التجهيز قبل النوم: الجواز، والإحرام، والأدوية.', url: '/guide#ready' },
  miqat: { kind: 'miqat', title: 'اقتربنا من الميقات', body: 'استعدّ للإحرام: البس الإحرام، وانوِ العمرة عند الميقات وقل «لبيك عمرة». رفيق العمرة معك خطوة بخطوة.', url: '/guide/umrah' },
  custom: { kind: 'custom', title: 'حملة سراج الحرمين', body: '', url: '/portal' },
} as const

const DAY_MS = 86_400_000
/**
 * The owner and booking staff send anything to any trip. A supervisor sends only the ready-made reminders,
 * from two days before departure until the return day: no free text, and no messages to trips far off.
 */
export function canSendPush(role: Role, kind: string, trip: { depart_date: string; return_date: string }, today: string): boolean {
  if (role !== 'supervisor') return true
  if (kind !== 'night_before' && kind !== 'miqat') return false
  const t = Date.parse(`${today}T00:00:00Z`)
  return t >= Date.parse(`${trip.depart_date}T00:00:00Z`) - 2 * DAY_MS && t <= Date.parse(`${trip.return_date}T00:00:00Z`)
}

export type PushMessageInput = { tripId: string; kind: string; title: string; body: string; url: string }

export async function sendToTrip(
  db: Db, staff: { id: string }, msg: PushMessageInput, now: Date, fetcher: Fetcher = (u, i) => fetch(u, i),
): Promise<{ sent: number; failed: number; gone: number }> {
  const vapid = await getVapid(db)
  const subs = await pushRecipients(db, msg.tripId)
  const data = JSON.stringify({ title: msg.title, body: msg.body, url: msg.url })
  let sent = 0, failed = 0, gone = 0
  for (const s of subs) {
    const r = await pushOne(db, vapid, s, data, fetcher)
    if (r === 'sent') sent++; else if (r === 'gone') gone++; else failed++
  }
  await logPush(db, msg.tripId, msg.kind, msg.title, msg.body, sent, failed, staff.id, now)
  return { sent, failed, gone }
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string }

/** Encrypt and send one message to one subscription; a subscription the push service says is gone is deleted. */
export async function pushOne(db: Db, vapid: Vapid, s: Sub, data: string, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<'sent' | 'gone' | 'failed'> {
  try {
    const payload = await buildPushPayload(
      { data, options: { ttl: 12 * 60 * 60, urgency: 'high' } },
      { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } },
      { subject: SUBJECT, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
    )
    const res = await fetcher(s.endpoint, payload as RequestInit)
    if (res.status === 404 || res.status === 410) { await db.run('DELETE FROM push_subscriptions WHERE id = ?', s.id); return 'gone' }
    return res.ok ? 'sent' : 'failed'
  } catch { return 'failed' }
}

export async function logPush(db: Db, tripId: string, kind: string, title: string, body: string, sent: number, failed: number, staffId: string, now: Date) {
  await db.run('INSERT INTO push_log (id, trip_id, kind, title, body, sent, failed, staff_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    crypto.randomUUID(), tripId, kind, title, body, sent, failed, staffId, now.toISOString())
}
