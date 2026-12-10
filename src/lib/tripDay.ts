import type { Db } from '@/lib/db'
import { getVapid, logPush, pushData, pushOne, pushT, type Fetcher } from '@/lib/push'
import { qatarDate } from '@/lib/trips'
import type { Locale } from '@/i18n/config'

/**
 * «يوم السفر»: a trip's day-by-day plan (generated from its dates until staff edit it), where a pilgrim's trip
 * stands today, what their card shows, and the push notices around travel day. See ADR-001.
 */

export type TripDates = { depart_date: string; return_date: string; visits_madinah: number }
export type ScheduleItem = { day: number; time: string; title: string; note: string }

const DAY = 86_400_000
const dayNo = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY
const LIVE = "('pending', 'review', 'paid')"
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export function tripLength(t: TripDates): number {
  return Math.max(1, dayNo(t.return_date) - dayNo(t.depart_date) + 1)
}

/** The plan every trip has without anyone writing it: leave, arrive and perform Umrah, stay, leave Makkah, arrive home. */
export function defaultSchedule(t: TripDates): ScheduleItem[] {
  const n = tripLength(t)
  const item = (day: number, title: string, note = ''): ScheduleItem => ({ day, time: '', title, note })
  const out: ScheduleItem[] = [item(1, 'تتحرك الحافلة من الدوحة', 'الطريق بالبر قرابة يوم، ويُحرم الجميع من الميقات بتنبيه المشرف.')]
  if (n >= 2) out.push(item(2, 'الوصول إلى مكة المكرمة والسكن في الفندق'), item(2, 'أداء العمرة مع المشرف', 'افتح رفيق العمرة ليعدّ أشواطك.'))
  for (let d = 3; d <= n - 2; d++) out.push(item(d, 'يوم في مكة المكرمة', 'الصلوات في المسجد الحرام، والوقت لك.'))
  if (t.visits_madinah && n >= 4) out.push(item(Math.max(3, n - 2), 'زيارة المدينة المنورة', 'يحدد المشرف موعدها ويبلغكم به.'))
  if (n >= 3) out.push(item(n - 1, 'التحرك من مكة المكرمة إلى الدوحة'))
  if (n >= 2) out.push(item(n, 'الوصول إلى الدوحة بإذن الله'))
  return out.sort((a, b) => a.day - b.day)
}

export async function tripSchedule(db: Db, tripId: string): Promise<{ edited: boolean; items: ScheduleItem[] }> {
  const rows = await db.all<ScheduleItem>('SELECT day, time, title, note FROM trip_schedule WHERE trip_id = ? ORDER BY day, sort', tripId)
  if (rows.length) return { edited: true, items: rows }
  const trip = await db.first<TripDates>('SELECT depart_date, return_date, visits_madinah FROM trips WHERE id = ?', tripId)
  return { edited: false, items: trip ? defaultSchedule(trip) : [] }
}

export async function saveSchedule(db: Db, tripId: string, items: ScheduleItem[], staffId: string): Promise<{ ok: true } | { ok: false; error: 'not_found' } | { ok: false; error: 'invalid'; line: number }> {
  const trip = await db.first<TripDates>('SELECT depart_date, return_date, visits_madinah FROM trips WHERE id = ?', tripId)
  if (!trip) return { ok: false, error: 'not_found' }
  const n = tripLength(trip)
  const clean = items.slice(0, 120).map((i) => ({ day: Number(i.day), time: String(i.time ?? '').trim(), title: String(i.title ?? '').trim().replace(/\s+/g, ' '), note: String(i.note ?? '').trim().replace(/\s+/g, ' ') }))
  const bad = clean.findIndex((i) => !Number.isInteger(i.day) || i.day < 1 || i.day > n || (i.time && !TIME.test(i.time)) || !i.title || i.title.length > 80 || i.note.length > 160)
  if (bad >= 0) return { ok: false, error: 'invalid', line: bad }
  await db.batch([
    { sql: 'DELETE FROM trip_schedule WHERE trip_id = ?', params: [tripId] },
    ...clean.map((i, k) => ({ sql: 'INSERT INTO trip_schedule (id, trip_id, day, time, title, note, sort) VALUES (?, ?, ?, ?, ?, ?, ?)', params: [crypto.randomUUID(), tripId, i.day, i.time, i.title, i.note, k] })),
    { sql: "INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'schedule', 'trip', ?, ?)", params: [crypto.randomUUID(), staffId, tripId, JSON.stringify({ items: clean.length })] },
  ])
  return { ok: true }
}

export async function resetSchedule(db: Db, tripId: string) {
  await db.run('DELETE FROM trip_schedule WHERE trip_id = ?', tripId)
}

export type DayOf = { phase: 'before'; days: number } | { phase: 'during'; day: number; of: number } | { phase: 'after' }

/** Shows or hides the day-by-day plan in «حجزي» for one trip. Off by default. */
export async function setScheduleVisible(db: Db, tripId: string, on: boolean, staffId: string): Promise<void> {
  await db.batch([
    { sql: 'UPDATE trips SET show_schedule = ? WHERE id = ?', params: [on ? 1 : 0, tripId] },
    { sql: "INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'schedule_visible', 'trip', ?, ?)", params: [crypto.randomUUID(), staffId, tripId, JSON.stringify({ on })] },
  ])
}

export function dayOf(t: TripDates, today: string): DayOf {
  const d = dayNo(today) - dayNo(t.depart_date)
  const n = tripLength(t)
  if (d < 0) return { phase: 'before', days: -d }
  if (d < n) return { phase: 'during', day: d + 1, of: n }
  return { phase: 'after' }
}

export type Rider = { name: string; bus: number | null; seat: number | null; time: string; supervisor: string; supervisorPhone: string; updatedAt: string | null; boarded: boolean; boardedBack: boolean }
export type TripDayView = {
  mode: 'none' | 'soon' | 'during' | 'after'
  day: DayOf
  departDate: string
  riders: Rider[]
  /** Staff turned the day-by-day plan on for this trip. */
  plan: boolean
  today: ScheduleItem[]
  tomorrow: ScheduleItem[]
}

/** What «رحلتي» shows for one booking at a moment: nothing early, the bus from 2 days before through day 1, the plan during. */
export async function tripDayView(db: Db, bookingId: string, now: Date): Promise<TripDayView> {
  const trip = await db.first<TripDates & { id: string; show_schedule: number }>(
    'SELECT t.id, t.depart_date, t.return_date, t.visits_madinah, t.show_schedule FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?', bookingId)
  const empty: TripDayView = { mode: 'none', day: { phase: 'after' }, departDate: '', riders: [], plan: false, today: [], tomorrow: [] }
  if (!trip) return empty
  const day = dayOf(trip, qatarDate(now))
  const riders = (await db.all<{ name_ar: string; bus_no: number | null; seat_no: number | null; depart_time: string | null; supervisor_name: string | null; supervisor_phone: string | null; updated_at: string | null; go: number; back: number }>(
    `SELECT p.name_ar, p.bus_no, p.seat_no, bu.depart_time, bu.supervisor_name, bu.supervisor_phone, bu.updated_at,
            EXISTS (SELECT 1 FROM boarding g WHERE g.pilgrim_id = p.id AND g.leg = 'go') AS go,
            EXISTS (SELECT 1 FROM boarding r WHERE r.pilgrim_id = p.id AND r.leg = 'back') AS back
     FROM pilgrims p LEFT JOIN buses bu ON bu.trip_id = ? AND bu.no = p.bus_no
     WHERE p.booking_id = ? AND p.takes_seat = 1 ORDER BY p.is_lead DESC, p.created_at`, trip.id, bookingId,
  )).map((r) => ({
    name: r.name_ar, bus: r.bus_no, seat: r.seat_no, time: r.depart_time ?? '', supervisor: r.supervisor_name ?? '', supervisorPhone: r.supervisor_phone ?? '',
    updatedAt: r.updated_at, boarded: !!r.go, boardedBack: !!r.back,
  }))
  const soon = (day.phase === 'before' && day.days <= 2) || (day.phase === 'during' && day.day === 1)
  const mode = soon ? 'soon' : day.phase === 'during' ? 'during' : day.phase === 'after' ? 'after' : 'none'
  const plan = !!trip.show_schedule
  let today: ScheduleItem[] = [], tomorrow: ScheduleItem[] = []
  if (plan && day.phase === 'during') {
    const { items } = await tripSchedule(db, trip.id)
    today = items.filter((i) => i.day === day.day)
    tomorrow = items.filter((i) => i.day === day.day + 1)
  }
  return { mode, day, departDate: trip.depart_date, riders, plan, today, tomorrow }
}

type SubRow = { id: string; endpoint: string; p256dh: string; auth: string; bus_no: number | null; seat_no: number | null; depart_time: string | null; lang: string }

const hhmm = (t: string | null) => (t && TIME.test(t) ? t : '')

type PushText = { title: string; body: string; url: string; lang: Locale }

/** The bus-change notice in a booking's language; `time` is HH:MM or empty. */
export function busChangeText(lang: string, busNo: number, time: string): PushText {
  const { locale, t } = pushT(lang)
  return { title: t('push.busChange.title', { bus: String(busNo) }), body: time ? t('push.busChange.bodyTime', { time }) : t('push.busChange.body'), url: '/portal', lang: locale }
}

/** The night-before reminder in a booking's language, with the lead's bus, time and seat when known. */
export function nightBeforeText(lang: string, ride: { bus_no: number | null; seat_no: number | null; depart_time: string | null }): PushText {
  const { locale, t } = pushT(lang)
  const parts = [
    ride.bus_no ? t('push.nightBefore.bus', { n: String(ride.bus_no) }) : '',
    hhmm(ride.depart_time) ? t('push.nightBefore.time', { time: ride.depart_time! }) : '',
    ride.seat_no ? t('push.nightBefore.seat', { n: String(ride.seat_no) }) : '',
  ].filter(Boolean)
  const body = `${parts.length ? parts.join(t('push.nightBefore.join')) + '. ' : ''}${t('push.nightBefore.tail')}`
  return { title: t('push.nightBefore.title'), body, url: '/portal', lang: locale }
}

/** The review ask after the trip, in a booking's language. */
export function reviewAskText(lang: string): PushText {
  const { locale, t } = pushT(lang)
  return { title: t('push.review.title'), body: t('push.review.body'), url: '/portal', lang: locale }
}

/** Staff changed a bus's leaving time: tell the riders of that bus, and only them. */
export async function notifyBusChange(db: Db, tripId: string, busNo: number, now: Date, fetcher?: Fetcher) {
  const bus = await db.first<{ depart_time: string }>('SELECT depart_time FROM buses WHERE trip_id = ? AND no = ?', tripId, busNo)
  const subs = await db.all<SubRow>(
    `SELECT DISTINCT s.id, s.endpoint, s.p256dh, s.auth, NULL AS bus_no, NULL AS seat_no, NULL AS depart_time, b.lang FROM push_subscriptions s
     JOIN bookings b ON b.id = s.booking_id JOIN pilgrims p ON p.booking_id = b.id
     WHERE s.staff_id IS NULL AND b.trip_id = ? AND b.status IN ${LIVE} AND p.bus_no = ?`, tripId, busNo)
  const time = hhmm(bus?.depart_time ?? '')
  // Each rider in their booking's language (ADR-011); the log keeps the Arabic.
  const ar = busChangeText('ar', busNo, time)
  return sendEach(db, tripId, 'bus_change', ar.title, ar.body, subs.map((s) => ({ s, data: pushData(busChangeText(s.lang, busNo, time)) })), 'system', now, fetcher)
}

/** True in the hour that starts at 20:00 Qatar time (the cron runs hourly in UTC). */
export function nightBeforeDue(now: Date): boolean {
  return new Date(now.getTime() + 3 * 3600_000).getUTCHours() === 20
}

/** Each trip leaving tomorrow gets one reminder, with each subscriber's own bus, time and seat. */
export async function sendNightBefore(db: Db, now: Date, fetcher?: Fetcher) {
  if (!nightBeforeDue(now)) return []
  const tomorrow = qatarDate(new Date(now.getTime() + DAY))
  const trips = await db.all<{ id: string }>(
    `SELECT id FROM trips WHERE depart_date = ? AND NOT EXISTS (SELECT 1 FROM push_log l WHERE l.trip_id = trips.id AND l.kind = 'auto_night_before')`, tomorrow)
  const out: { tripId: string; sent: number; failed: number; gone: number }[] = []
  for (const t of trips) {
    const subs = await db.all<SubRow>(
      `SELECT s.id, s.endpoint, s.p256dh, s.auth, MIN(p.bus_no) AS bus_no, MIN(p.seat_no) AS seat_no, MIN(bu.depart_time) AS depart_time, MIN(b.lang) AS lang
       FROM push_subscriptions s JOIN bookings b ON b.id = s.booking_id JOIN pilgrims p ON p.booking_id = b.id AND p.is_lead = 1
       LEFT JOIN buses bu ON bu.trip_id = b.trip_id AND bu.no = p.bus_no
       WHERE s.staff_id IS NULL AND b.trip_id = ? AND b.status IN ${LIVE} GROUP BY s.id`, t.id)
    const messages = subs.map((s) => ({ s, data: pushData(nightBeforeText(s.lang, s)) }))
    out.push({ tripId: t.id, ...(await sendEach(db, t.id, 'auto_night_before', nightBeforeText('ar', { bus_no: null, seat_no: null, depart_time: null }).title, 'تذكير ليلة السفر التلقائي', messages, 'system', now, fetcher)) })
  }
  return out
}

/**
 * The evening after a trip returns, each subscriber gets one ask to review the campaign, once per trip.
 * Only when the owner has set a review link; the notice opens «حجزي», where the review card waits.
 */
export async function sendReviewAsk(db: Db, now: Date, fetcher?: Fetcher) {
  if (!nightBeforeDue(now)) return []
  const link = await db.first<{ value: string }>("SELECT value FROM settings WHERE key = 'review_url'")
  if (!link?.value) return []
  const yesterday = qatarDate(new Date(now.getTime() - DAY))
  const trips = await db.all<{ id: string }>(
    `SELECT id FROM trips WHERE return_date = ? AND NOT EXISTS (SELECT 1 FROM push_log l WHERE l.trip_id = trips.id AND l.kind = 'auto_review')`, yesterday)
  const out: { tripId: string; sent: number; failed: number; gone: number }[] = []
  for (const t of trips) {
    const subs = await db.all<SubRow>(
      `SELECT s.id, s.endpoint, s.p256dh, s.auth, NULL AS bus_no, NULL AS seat_no, NULL AS depart_time, MIN(b.lang) AS lang
       FROM push_subscriptions s JOIN bookings b ON b.id = s.booking_id
       WHERE s.staff_id IS NULL AND b.trip_id = ? AND b.status IN ${LIVE} GROUP BY s.id`, t.id)
    const ar = reviewAskText('ar')
    const messages = subs.map((s) => ({ s, data: pushData(reviewAskText(s.lang)) }))
    out.push({ tripId: t.id, ...(await sendEach(db, t.id, 'auto_review', ar.title, ar.body, messages, 'system', now, fetcher)) })
  }
  return out
}

async function sendEach(db: Db, tripId: string, kind: string, title: string, body: string, messages: { s: SubRow; data: string }[], staffId: string, now: Date, fetcher?: Fetcher) {
  const vapid = await getVapid(db)
  let sent = 0, failed = 0, gone = 0
  for (const m of messages) {
    const r = await pushOne(db, vapid, m.s, m.data, fetcher)
    if (r === 'sent') sent++; else if (r === 'gone') gone++; else failed++
  }
  await logPush(db, tripId, kind, title, body, sent, failed, staffId, now)
  return { sent, failed, gone }
}
