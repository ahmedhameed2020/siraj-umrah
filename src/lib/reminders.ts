import type { Db } from './db'
import { getPortal } from './portal'
import { getVapid, logPush, pushData, pushOne, pushT, type Fetcher } from './push'
import { SEAT_HOLDING, qatarDate } from './trips'
import type { Locale } from '@/i18n/config'

/**
 * Automatic countdown reminders (ADR-013), sent by the hourly cron:
 *   auto_7d   seven days before departure, between 12:00 and 20:59 Qatar time
 *   auto_3d   three days before, same hours
 *   auto_bus  on departure day, in the run 60–120 minutes before that pilgrim's bus leaves
 * Each is personal: it names what the booking still lacks (documents, the balance) or, when nothing is missing,
 * what to do next. Once per booking and kind (auto_reminders); only bookings that travel with us; each owner switch
 * (remind_7d, remind_3d, remind_bus) is on unless set to '0'. The amount owed is never written in a notice.
 */

const DAY = 86_400_000
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const LIVE_TRAVELLER = `b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`

export const COUNTDOWNS = [
  { kind: 'auto_7d', days: 7, key: 'remind_7d' },
  { kind: 'auto_3d', days: 3, key: 'remind_3d' },
] as const
export type ReminderKind = 'auto_7d' | 'auto_3d' | 'auto_bus'
export const REMINDER_KEYS: Record<ReminderKind, 'remind_7d' | 'remind_3d' | 'remind_bus'> = { auto_7d: 'remind_7d', auto_3d: 'remind_3d', auto_bus: 'remind_bus' }

type Sub = { id: string; endpoint: string; p256dh: string; auth: string }
type PushText = { title: string; body: string; url: string; lang: Locale }
export interface Needs { docs: boolean; pay: boolean }

const qatarHour = (now: Date) => new Date(now.getTime() + 3 * 3600_000).getUTCHours()
/** Countdown reminders go out in the daytime only: from 12:00 to 20:59 Qatar time. */
export const countdownHour = (now: Date) => { const h = qatarHour(now); return h >= 12 && h <= 20 }

/** Minutes from `now` until HH:MM on `date`, both in Qatar time; null when the time isn't set. */
export function minutesUntil(date: string, time: string, now: Date): number | null {
  const m = TIME.exec(time.trim())
  if (!m) return null
  const at = Date.parse(`${date}T${m[1]}:${m[2]}:00+03:00`)
  return Math.round((at - now.getTime()) / 60_000)
}

/** The countdown text in a booking's language, naming what is missing when anything is. */
export function countdownText(lang: string, days: 7 | 3, needs: Needs): PushText {
  const { locale, t } = pushT(lang)
  const items = [needs.docs ? t('push.countdown.docs') : '', needs.pay ? t('push.countdown.pay') : ''].filter(Boolean)
  const body = items.length
    ? t('push.countdown.needs', { items: items.join(t('push.countdown.and')) })
    : t(days === 7 ? 'push.countdown.ready7' : 'push.countdown.ready3')
  return { title: t(days === 7 ? 'push.countdown.title7' : 'push.countdown.title3'), body, url: '/portal', lang: locale }
}

/** The departure-morning text: this bus and its time. */
export function busSoonText(lang: string, bus: number, time: string): PushText {
  const { locale, t } = pushT(lang)
  return { title: t('push.busSoon.title', { bus: String(bus), time }), body: t('push.busSoon.body'), url: '/portal/wallet', lang: locale }
}

/** What a booking still lacks, from the same data «حجزي» shows. */
export async function needsOf(db: Db, bookingId: string): Promise<Needs> {
  const p = await getPortal(db, bookingId)
  if (!p) return { docs: false, pay: false }
  const docs = p.pilgrims.some((x) => Object.values(x.documents).some((d) => !d || d.status === 'unclear'))
  return { docs, pay: !!p.remaining && p.remaining > 0 }
}

const on = (settings: Record<string, string>, key: string) => settings[key] !== '0'

async function subsOf(db: Db, bookingId: string) {
  return db.all<Sub>('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE booking_id = ? AND staff_id IS NULL', bookingId)
}

/** Send one reminder to every phone of a booking, then mark it sent (even if a phone failed: no retry storms). */
async function sendToBooking(db: Db, vapid: Awaited<ReturnType<typeof getVapid>>, bookingId: string, kind: ReminderKind, text: PushText, now: Date, fetcher?: Fetcher) {
  // Claim first, so two overlapping runs can't both send.
  const claim = await db.run('INSERT OR IGNORE INTO auto_reminders (booking_id, kind, sent_at) VALUES (?, ?, ?)', bookingId, kind, now.toISOString())
  if (claim.changes === 0) return { sent: 0, failed: 0 }
  let sent = 0, failed = 0
  for (const s of await subsOf(db, bookingId)) {
    const r = await pushOne(db, vapid, s, pushData(text), fetcher)
    if (r === 'sent') sent++; else if (r === 'failed') failed++
  }
  return { sent, failed }
}

/** The cron's countdown step. Returns what it sent, per trip and kind. */
export async function sendCountdown(db: Db, now: Date, fetcher?: Fetcher) {
  const rows = await db.all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key IN ('remind_7d', 'remind_3d', 'remind_bus')")
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  const out: { tripId: string; kind: ReminderKind; sent: number; failed: number }[] = []
  let vapid: Awaited<ReturnType<typeof getVapid>> | null = null
  const getV = async () => (vapid ??= await getVapid(db))

  if (countdownHour(now)) {
    for (const c of COUNTDOWNS) {
      if (!on(settings, c.key)) continue
      const depart = qatarDate(new Date(now.getTime() + c.days * DAY))
      const due = await db.all<{ id: string; lang: string; trip_id: string }>(
        `SELECT b.id, b.lang, b.trip_id FROM bookings b JOIN trips t ON t.id = b.trip_id
         WHERE t.depart_date = ? AND ${LIVE_TRAVELLER}
           AND NOT EXISTS (SELECT 1 FROM auto_reminders r WHERE r.booking_id = b.id AND r.kind = ?)
           AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.booking_id = b.id AND s.staff_id IS NULL)`, depart, c.kind)
      out.push(...await sendGrouped(db, due, c.kind, now, async (b) => countdownText(b.lang, c.days, await needsOf(db, b.id)), countdownText('ar', c.days, { docs: false, pay: false }), getV, fetcher))
    }
  }

  if (on(settings, 'remind_bus')) {
    const today = qatarDate(now)
    const buses = await db.all<{ trip_id: string; no: number; depart_time: string }>(
      `SELECT bu.trip_id, bu.no, bu.depart_time FROM buses bu JOIN trips t ON t.id = bu.trip_id WHERE t.depart_date = ? AND bu.depart_time != ''`, today)
    for (const bus of buses) {
      const mins = minutesUntil(today, bus.depart_time, now)
      // The cron runs on the hour, so exactly one run lands in (60, 120].
      if (mins == null || mins <= 60 || mins > 120) continue
      const due = await db.all<{ id: string; lang: string; trip_id: string }>(
        `SELECT DISTINCT b.id, b.lang, b.trip_id FROM bookings b JOIN pilgrims p ON p.booking_id = b.id
         WHERE b.trip_id = ? AND p.bus_no = ? AND ${LIVE_TRAVELLER}
           AND NOT EXISTS (SELECT 1 FROM auto_reminders r WHERE r.booking_id = b.id AND r.kind = 'auto_bus')
           AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.booking_id = b.id AND s.staff_id IS NULL)`, bus.trip_id, bus.no)
      const time = bus.depart_time.trim()
      out.push(...await sendGrouped(db, due, 'auto_bus', now, async (b) => busSoonText(b.lang, bus.no, time), busSoonText('ar', bus.no, time), getV, fetcher))
    }
  }
  return out
}

async function sendGrouped(
  db: Db, due: { id: string; lang: string; trip_id: string }[], kind: ReminderKind, now: Date,
  textOf: (b: { id: string; lang: string }) => Promise<PushText>, ar: PushText, getV: () => Promise<Awaited<ReturnType<typeof getVapid>>>, fetcher?: Fetcher,
) {
  const byTrip = new Map<string, { sent: number; failed: number }>()
  for (const b of due) {
    const text = await textOf(b)
    const r = await sendToBooking(db, await getV(), b.id, kind, text, now, fetcher)
    const t = byTrip.get(b.trip_id) ?? { sent: 0, failed: 0 }
    t.sent += r.sent; t.failed += r.failed
    byTrip.set(b.trip_id, t)
  }
  const out: { tripId: string; kind: ReminderKind; sent: number; failed: number }[] = []
  for (const [tripId, t] of byTrip) {
    // The log keeps the Arabic text; each phone got its own language and its own missing items.
    await logPush(db, tripId, kind, ar.title, ar.body, t.sent, t.failed, 'system', now)
    out.push({ tripId, kind, sent: t.sent, failed: t.failed })
  }
  return out
}

/** For the owner's settings page: the last automatic sends, newest first. */
export async function recentAutoSends(db: Db, limit = 8) {
  return db.all<{ trip_name: string; kind: ReminderKind; sent: number; failed: number; created_at: string }>(
    `SELECT t.name AS trip_name, l.kind, l.sent, l.failed, l.created_at FROM push_log l JOIN trips t ON t.id = l.trip_id
     WHERE l.kind IN ('auto_7d', 'auto_3d', 'auto_bus') ORDER BY l.created_at DESC LIMIT ?`, limit)
}
