import { beforeEach, describe, expect, test } from 'vitest'
import { googleCalendarUrl, tripCalendar } from '@/lib/calendar'
import { createDb, type Db } from '@/lib/db'
import { saveSubscription, type PushSub } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { busSoonText, countdownHour, countdownText, minutesUntil, sendCountdown } from '@/lib/reminders'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

// The seeded trip leaves 18 December 2026 and returns on the 28th.
const TRIP = 'trip-2026-12-18'
const BOOKED = new Date('2026-12-01T08:00:00Z')
const WEEK_NOON = new Date('2026-12-11T09:00:00Z') // 12:00 in Qatar, a week before
let db: Db
let bookingId: string

async function fakeSub(endpoint: string): Promise<PushSub> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}
function recorder() {
  const urls: string[] = []
  return { urls, fetcher: async (url: string) => { urls.push(url); return new Response(null, { status: 201 }) } }
}
const sentRows = async (kind: string) => (await db.all('SELECT booking_id FROM auto_reminders WHERE kind = ?', kind)).length

beforeEach(async () => {
  db = createDb(await migratedD1())
  const r = await createBooking(db, registration(), BOOKED)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
})

describe('countdown texts', () => {
  test('name what is missing, without the amount; otherwise say what to do next', () => {
    expect(countdownText('ar', 7, { docs: true, pay: true })).toMatchObject({ title: 'باقي أسبوع على رحلتك', body: 'ينقص حجزك: مستندات وباقي المبلغ. أكمله من «حجزي».' })
    expect(countdownText('ar', 3, { docs: false, pay: true }).body).toBe('ينقص حجزك: باقي المبلغ. أكمله من «حجزي».')
    expect(countdownText('ar', 7, { docs: false, pay: false }).body).toContain('أوراقك مكتملة')
    expect(countdownText('en', 3, { docs: true, pay: false })).toMatchObject({ title: '3 days until your trip', lang: 'en' })
    expect(countdownText('ur', 7, { docs: false, pay: false }).lang).toBe('ur')
    expect(busSoonText('ar', 2, '06:30').title).toBe('الحافلة 2 تتحرك الساعة 06:30')
  })

  test('daytime only, and the minutes to a Qatar-time bus', () => {
    expect(countdownHour(new Date('2026-12-11T09:00:00Z'))).toBe(true) // 12:00
    expect(countdownHour(new Date('2026-12-11T17:59:00Z'))).toBe(true) // 20:59
    expect(countdownHour(new Date('2026-12-11T06:00:00Z'))).toBe(false) // 09:00
    expect(countdownHour(new Date('2026-12-11T18:00:00Z'))).toBe(false) // 21:00
    expect(minutesUntil('2026-12-18', '06:00', new Date('2026-12-18T01:00:00Z'))).toBe(120)
    expect(minutesUntil('2026-12-18', '', new Date())).toBeNull()
  })
})

describe('sendCountdown (ADR-013)', () => {
  test('a week before at noon: once per booking, only to bookings with a phone', async () => {
    const { urls, fetcher } = recorder()
    expect(await sendCountdown(db, WEEK_NOON, fetcher)).toEqual([]) // no phone yet: nothing sent, nothing marked
    expect(await sentRows('auto_7d')).toBe(0)
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/a'), bookingId, BOOKED)
    expect(await sendCountdown(db, WEEK_NOON, fetcher)).toEqual([{ tripId: TRIP, kind: 'auto_7d', sent: 1, failed: 0 }])
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/a'])
    expect(await sendCountdown(db, new Date(WEEK_NOON.getTime() + 3600_000), fetcher)).toEqual([])
    expect(urls).toHaveLength(1)
    const log = await db.first<{ kind: string; title: string; staff_id: string }>("SELECT kind, title, staff_id FROM push_log WHERE kind = 'auto_7d'")
    expect(log).toEqual({ kind: 'auto_7d', title: 'باقي أسبوع على رحلتك', staff_id: 'system' })
  })

  test('not at night, not when switched off, not for cancelled bookings', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/a'), bookingId, BOOKED)
    const { urls, fetcher } = recorder()
    await sendCountdown(db, new Date('2026-12-11T05:00:00Z'), fetcher) // 08:00 Qatar
    await db.run("INSERT INTO settings (key, value) VALUES ('remind_7d', '0')")
    await sendCountdown(db, WEEK_NOON, fetcher)
    expect(urls).toEqual([])
    await db.run("UPDATE settings SET value = '1' WHERE key = 'remind_7d'")
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", bookingId)
    await sendCountdown(db, WEEK_NOON, fetcher)
    expect(urls).toEqual([])
  })

  test('three days before, its own reminder', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/a'), bookingId, BOOKED)
    const { urls, fetcher } = recorder()
    await sendCountdown(db, WEEK_NOON, fetcher)
    await sendCountdown(db, new Date('2026-12-15T10:00:00Z'), fetcher)
    expect(urls).toHaveLength(2)
    expect(await sentRows('auto_3d')).toBe(1)
  })

  test('departure morning: the run 60–120 minutes before that bus leaves, to its riders only', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/a'), bookingId, BOOKED)
    await db.run("INSERT INTO buses (trip_id, no, depart_time) VALUES (?, 1, '06:00')", TRIP)
    const { urls, fetcher } = recorder()
    await sendCountdown(db, new Date('2026-12-18T01:00:00Z'), fetcher) // 04:00 Qatar, 120 min: but nobody rides bus 1 yet
    expect(urls).toEqual([])
    await db.run('UPDATE pilgrims SET bus_no = 1 WHERE booking_id = ?', bookingId)
    await sendCountdown(db, new Date('2026-12-18T00:00:00Z'), fetcher) // 03:00 Qatar, 180 min: too early
    expect(urls).toEqual([])
    await sendCountdown(db, new Date('2026-12-18T01:00:00Z'), fetcher)
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/a'])
    await sendCountdown(db, new Date('2026-12-18T02:00:00Z'), fetcher) // 60 min: outside the window, and already sent
    expect(urls).toHaveLength(1)
  })
})

describe('trip calendar', () => {
  test('the whole trip, plus the bus when it has a time, with alarms', async () => {
    const plain = (await tripCalendar(db, bookingId, 'ar', BOOKED))!
    expect(plain).toContain('DTSTART;VALUE=DATE:20261218')
    expect(plain).toContain('DTEND;VALUE=DATE:20261229')
    expect(plain).not.toContain('UID:bus-')
    expect(plain.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    await db.run("INSERT INTO buses (trip_id, no, depart_time) VALUES (?, 1, '06:00')", TRIP)
    await db.run('UPDATE pilgrims SET bus_no = 1 WHERE booking_id = ?', bookingId)
    const withBus = (await tripCalendar(db, bookingId, 'en', BOOKED))!
    expect(withBus).toContain('DTSTART:20261218T030000Z')
    expect(withBus).toContain('TRIGGER:-PT2H')
    expect(withBus).toContain('SUMMARY:Bus 1 leaves')
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", bookingId)
    expect(await tripCalendar(db, bookingId, 'ar', BOOKED)).toBeNull()
  })

  test('Android gets a Google Calendar link: the bus time when set, else the whole trip', async () => {
    const trip = new URL((await googleCalendarUrl(db, bookingId, 'ar'))!)
    expect(trip.host).toBe('calendar.google.com')
    expect(trip.searchParams.get('dates')).toBe('20261218/20261229')
    expect(trip.searchParams.get('ctz')).toBe('Asia/Qatar')
    await db.run("INSERT INTO buses (trip_id, no, depart_time) VALUES (?, 1, '06:00')", TRIP)
    await db.run('UPDATE pilgrims SET bus_no = 1 WHERE booking_id = ?', bookingId)
    const bus = new URL((await googleCalendarUrl(db, bookingId, 'en'))!)
    expect(bus.searchParams.get('dates')).toBe('20261218T060000/20261218T063000')
    expect(bus.searchParams.get('text')).toContain('Bus 1 leaves')
  })
})
