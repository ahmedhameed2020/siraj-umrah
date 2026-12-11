import type { Role } from './auth'
import { buildPushPayload } from '@block65/webcrypto-web-push'
import type { Db } from '@/lib/db'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config'
import { DICTS } from '@/i18n/dict'
import { makeT, type TFunction } from '@/i18n/t'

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
    const rows = await db.all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key IN ('push_vapid_public', 'push_vapid_private', 'push_vapid')")
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    // A pair saved by an earlier version, as two rows, is kept: phones already subscribed with its public half.
    if (m.push_vapid_public && m.push_vapid_private) return { publicKey: m.push_vapid_public, privateKey: m.push_vapid_private }
    try {
      const pair = m.push_vapid ? JSON.parse(m.push_vapid) as Partial<Vapid> : null
      return pair?.publicKey && pair.privateKey ? { publicKey: pair.publicKey, privateKey: pair.privateKey } : null
    } catch { return null }
  }
  const have = await read()
  if (have) return have
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const pub = b64url(await crypto.subtle.exportKey('raw', kp.publicKey))
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey
  // Two requests at once must agree on one pair: both halves go in one row, inserted only if absent, then read back.
  await db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('push_vapid', ?)", JSON.stringify({ publicKey: pub, privateKey: jwk.d! }))
  return (await read())!
}

const B64URL = /^[A-Za-z0-9_-]+$/

/**
 * The browsers' own push services (Chrome and Android, Firefox, Safari and iPhone, Edge). The server posts to the
 * endpoint a phone hands it, so only these hosts are accepted: never an address someone else chose.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/]

export function knownPushHost(host: string): boolean {
  return PUSH_HOSTS.some((re) => re.test(host.toLowerCase()))
}

/** The subscription's keys if it looks like one a browser made (an https endpoint and two short base64url keys), else null. */
export function validSubscription(sub: PushSub): { endpoint: string; p256dh: string; auth: string } | null {
  let url: URL
  try { url = new URL(sub?.endpoint) } catch { return null }
  const { p256dh, auth } = sub.keys ?? ({} as PushSub['keys'])
  if (url.protocol !== 'https:' || sub.endpoint.length > 1000 || url.port || !knownPushHost(url.hostname)) return null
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

/** Pilgrim subscriptions of a trip, each with its booking's language (ADR-011). */
export async function pushRecipients(db: Db, tripId: string) {
  return db.all<{ id: string; endpoint: string; p256dh: string; auth: string; lang: string }>(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth, b.lang FROM push_subscriptions s JOIN bookings b ON b.id = s.booking_id
     WHERE b.trip_id = ? AND b.status IN ${LIVE} AND s.staff_id IS NULL ORDER BY s.created_at`, tripId)
}

/** `t` for a booking's language, over the whole dictionary (pure: no request needed), Arabic for anything unknown. */
export function pushT(lang: unknown): { locale: Locale; t: TFunction } {
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE
  return { locale, t: makeT(locale, DICTS[locale], DICTS.ar) }
}

/** The JSON a pilgrim's phone receives; `lang` lets the service worker set the notification's language and direction. */
export const pushData = (m: { title: string; body: string; url: string; lang: Locale }) => JSON.stringify(m)

const AR = DICTS.ar.push
/** Ready-made reminders. The Arabic shows on the staff screen; each pilgrim gets them in their booking's language. */
export const PUSH_TEMPLATES = {
  night_before: { kind: 'night_before', title: AR.nightBefore.title, body: AR.nightBefore.body, url: '/guide#ready', key: 'nightBefore' },
  miqat: { kind: 'miqat', title: AR.miqat.title, body: AR.miqat.body, url: '/guide/umrah', key: 'miqat' },
  custom: { kind: 'custom', title: DICTS.ar.common.brand.name, body: '', url: '/portal', key: null },
} as const

/** A ready-made reminder in a booking's language. */
export function templateText(kind: 'night_before' | 'miqat', lang: unknown): { title: string; body: string; url: string; lang: Locale } {
  const tpl = PUSH_TEMPLATES[kind]
  const { locale, t } = pushT(lang)
  return { title: t(`push.${tpl.key}.title`), body: t(`push.${tpl.key}.body`), url: tpl.url, lang: locale }
}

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
  // A ready-made reminder sent as written goes out in each booking's language; text typed by staff goes as typed.
  const tpl = msg.kind === 'night_before' || msg.kind === 'miqat' ? PUSH_TEMPLATES[msg.kind] : null
  const ready = !!tpl && msg.title === tpl.title && msg.body === tpl.body
  const dataFor = (lang: string) => pushData(ready
    ? templateText(msg.kind as 'night_before' | 'miqat', lang)
    : { title: msg.title, body: msg.body, url: msg.url, lang: DEFAULT_LOCALE })
  let sent = 0, failed = 0, gone = 0
  for (const s of subs) {
    const r = await pushOne(db, vapid, s, dataFor(s.lang), fetcher)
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

/**
 * «جرّب إشعارًا»: one test notification to one of this booking's own subscriptions, in the booking's language.
 * 'missing' when the endpoint is not saved for this booking (e.g. never turned on here).
 */
export async function sendTestPush(db: Db, bookingId: string, endpoint: string, fetcher?: Fetcher): Promise<'sent' | 'gone' | 'failed' | 'missing'> {
  const s = await db.first<Sub & { lang: string }>(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth, b.lang FROM push_subscriptions s JOIN bookings b ON b.id = s.booking_id
     WHERE s.endpoint = ? AND s.booking_id = ? AND s.staff_id IS NULL`, endpoint, bookingId)
  if (!s) return 'missing'
  const { locale, t } = pushT(s.lang)
  const data = pushData({ title: t('portal.notify.testTitle'), body: t('portal.notify.testBody'), url: '/portal/help', lang: locale })
  return pushOne(db, await getVapid(db), s, data, fetcher)
}

/** «إيقاف» on this phone: forget its subscription, only if it belongs to this booking (or to no one). */
export async function removeSubscription(db: Db, bookingId: string | null, endpoint: string): Promise<boolean> {
  const r = await db.run(
    'DELETE FROM push_subscriptions WHERE endpoint = ? AND staff_id IS NULL AND (booking_id IS NULL OR booking_id = ?)', endpoint, bookingId ?? '')
  return r.changes > 0
}
