import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { createBooking } from '@/lib/registration'
import { saveSubscription } from '@/lib/push'
import { saveBusInfo } from '@/lib/buses'
import { createFirstAdmin } from '@/lib/staff'
import {
  dayOf, defaultSchedule, nightBeforeDue, notifyBusChange, resetSchedule, saveSchedule, sendNightBefore, sendReviewAsk, setScheduleVisible, tripDayView, tripSchedule,
} from '@/lib/tripDay'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
const TRIP = { depart_date: '2026-12-18', return_date: '2026-12-28', visits_madinah: 1 }
let db: Db
let bookingId: string
let staffId: string
const BUS = { plate: '', driver_name: '', driver_phone: '', supervisor_name: 'أبو أحمد', supervisor_phone: '+97455500999', depart_time: '16:00' }

async function fakeSub(endpoint: string) {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}
const okFetch = (calls: string[]) => async (url: string) => { calls.push(url); return new Response(null, { status: 201 }) }

beforeEach(async () => {
  db = createDb(await migratedD1())
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  await db.run('UPDATE pilgrims SET bus_no = 2, seat_no = 14 WHERE booking_id = ?', bookingId)
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  staffId = a.id
  const bus = await saveBusInfo(db, TRIP_ID, 2, BUS, staffId)
  if (!bus.ok) throw new Error('bus')
})

describe('the generated schedule', () => {
  test('runs from leaving Doha to arriving back, one entry per day at least', () => {
    const s = defaultSchedule(TRIP)
    expect(s[0]).toMatchObject({ day: 1, title: 'تتحرك الحافلة من الدوحة' })
    expect(s.filter((i) => i.day === 2).map((i) => i.title)).toEqual(['الوصول إلى مكة المكرمة والسكن في الفندق', 'أداء العمرة مع المشرف'])
    expect(s.at(-1)).toMatchObject({ day: 11, title: 'الوصول إلى الدوحة بإذن الله' })
    expect(s.find((i) => i.day === 10)?.title).toBe('التحرك من مكة المكرمة إلى الدوحة')
    for (let d = 1; d <= 11; d++) expect(s.some((i) => i.day === d)).toBe(true)
  })

  test('a Madinah visit appears only when the trip visits Madinah, without a fixed day', () => {
    expect(defaultSchedule(TRIP).some((i) => i.title.includes('المدينة'))).toBe(true)
    expect(defaultSchedule({ ...TRIP, visits_madinah: 0 }).some((i) => i.title.includes('المدينة'))).toBe(false)
  })
})

describe('saving and resetting', () => {
  test('saved rows replace the generated schedule, and reset brings it back', async () => {
    expect((await tripSchedule(db, TRIP_ID)).edited).toBe(false)
    const ok = await saveSchedule(db, TRIP_ID, [
      { day: 1, time: '16:00', title: 'التجمع في مقر الحملة', note: '' },
      { day: 2, time: '', title: 'الوصول إلى مكة', note: 'العمرة بعد العشاء' },
    ], staffId)
    expect(ok).toEqual({ ok: true })
    const s = await tripSchedule(db, TRIP_ID)
    expect(s.edited).toBe(true)
    expect(s.items.map((i) => i.title)).toEqual(['التجمع في مقر الحملة', 'الوصول إلى مكة'])
    await resetSchedule(db, TRIP_ID)
    expect((await tripSchedule(db, TRIP_ID)).edited).toBe(false)
  })

  test('refuses a day outside the trip, a bad time or an empty title', async () => {
    expect(await saveSchedule(db, TRIP_ID, [{ day: 12, time: '', title: 'س', note: '' }], 's')).toEqual({ ok: false, error: 'invalid', line: 0 })
    expect(await saveSchedule(db, TRIP_ID, [{ day: 1, time: '25:00', title: 'س', note: '' }], 's')).toEqual({ ok: false, error: 'invalid', line: 0 })
    expect(await saveSchedule(db, TRIP_ID, [{ day: 1, time: '', title: ' ', note: '' }], 's')).toEqual({ ok: false, error: 'invalid', line: 0 })
  })
})

describe('which day of the trip', () => {
  test('counts days by Qatar date', () => {
    expect(dayOf(TRIP, '2026-12-17')).toEqual({ phase: 'before', days: 1 })
    expect(dayOf(TRIP, '2026-12-18')).toEqual({ phase: 'during', day: 1, of: 11 })
    expect(dayOf(TRIP, '2026-12-28')).toEqual({ phase: 'during', day: 11, of: 11 })
    expect(dayOf(TRIP, '2026-12-29')).toEqual({ phase: 'after' })
  })
})

describe('the portal view', () => {
  test('two days before: the bus, its time, seat and supervisor, and not yet boarded', async () => {
    const v = await tripDayView(db, bookingId, new Date('2026-12-16T09:00:00Z'))
    expect(v.mode).toBe('soon')
    expect(v.riders[0]).toMatchObject({ bus: 2, seat: 14, time: '16:00', supervisor: 'أبو أحمد', supervisorPhone: '+97455500999', boarded: false })
  })

  test('earlier than two days: nothing special', async () => {
    expect((await tripDayView(db, bookingId, new Date('2026-12-10T09:00:00Z'))).mode).toBe('none')
  })

  test('the plan stays hidden until staff turn it on for the trip', async () => {
    const v = await tripDayView(db, bookingId, new Date('2026-12-19T06:00:00Z'))
    expect(v.mode).toBe('during')
    expect(v.plan).toBe(false)
    expect(v.today).toEqual([])
    expect(v.tomorrow).toEqual([])
  })

  test('turning the plan on and off is logged', async () => {
    await setScheduleVisible(db, TRIP_ID, true, staffId)
    expect((await tripDayView(db, bookingId, new Date('2026-12-19T06:00:00Z'))).plan).toBe(true)
    await setScheduleVisible(db, TRIP_ID, false, staffId)
    expect((await tripDayView(db, bookingId, new Date('2026-12-19T06:00:00Z'))).plan).toBe(false)
    const n = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'schedule_visible' AND entity_id = ?", TRIP_ID)
    expect(n!.n).toBe(2)
  })

  test('during the trip: today and tomorrow from the schedule', async () => {
    await setScheduleVisible(db, TRIP_ID, true, staffId)
    const v = await tripDayView(db, bookingId, new Date('2026-12-19T06:00:00Z'))
    expect(v.mode).toBe('during')
    expect(v.day).toEqual({ phase: 'during', day: 2, of: 11 })
    expect(v.today.map((i) => i.title)).toContain('أداء العمرة مع المشرف')
    expect(v.tomorrow.every((i) => i.day === 3)).toBe(true)
  })

  test('boarding shows once the supervisor scans', async () => {
    const p = await db.first<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ?', bookingId)
    await db.run("INSERT INTO boarding (pilgrim_id, leg, at) VALUES (?, 'go', '2026-12-18T12:50:00Z')", p!.id)
    const v = await tripDayView(db, bookingId, new Date('2026-12-18T13:00:00Z'))
    expect(v.riders[0].boarded).toBe(true)
  })
})

describe('bus details', () => {
  test('saving stamps the time and says whether the leaving time changed', async () => {
    const same = await saveBusInfo(db, TRIP_ID, 2, BUS, staffId)
    expect(same).toEqual({ ok: true, timeChanged: false })
    const moved = await saveBusInfo(db, TRIP_ID, 2, { ...BUS, depart_time: '17:30' }, staffId)
    expect(moved).toEqual({ ok: true, timeChanged: true })
    expect((await db.first<{ updated_at: string }>('SELECT updated_at FROM buses WHERE trip_id = ? AND no = 2', TRIP_ID))!.updated_at).toMatch(/^\d{4}-/)
  })
})

describe('notices', () => {
  test('a changed bus time is pushed to that bus only', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/b2'), bookingId, NOW)
    const other = await createBooking(db, registration({ lead: { ...registration().lead, passport_no: 'B99999999', qid: '28481800999', phone: '+97455500777' } }), NOW)
    if (!other.ok) throw new Error('other')
    await db.run('UPDATE pilgrims SET bus_no = 1 WHERE booking_id = ?', other.bookingId)
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/b1'), other.bookingId, NOW)
    const calls: string[] = []
    const r = await notifyBusChange(db, TRIP_ID, 2, NOW, okFetch(calls))
    expect(r.sent).toBe(1)
    expect(calls).toEqual(['https://fcm.googleapis.com/fcm/send/b2'])
  })

  test('the night-before reminder goes at 20:00 Qatar the day before, once per trip', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/b2'), bookingId, NOW)
    expect(nightBeforeDue(new Date('2026-12-17T17:00:00Z'))).toBe(true)
    expect(nightBeforeDue(new Date('2026-12-17T16:00:00Z'))).toBe(false)
    const calls: string[] = []
    expect(await sendNightBefore(db, new Date('2026-12-16T17:00:00Z'), okFetch(calls))).toEqual([])
    const first = await sendNightBefore(db, new Date('2026-12-17T17:05:00Z'), okFetch(calls))
    expect(first).toEqual([{ tripId: TRIP_ID, sent: 1, failed: 0, gone: 0 }])
    expect(await sendNightBefore(db, new Date('2026-12-17T17:30:00Z'), okFetch(calls))).toEqual([])
    expect(calls).toHaveLength(1)
  })

  test('the day after return, at 20:00 Qatar, the review ask goes once per trip, only when a review link is set', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/r1'), bookingId, NOW)
    const calls: string[] = []
    const evening = new Date('2026-12-29T17:05:00Z')
    await db.run("UPDATE settings SET value = '' WHERE key = 'review_url'")
    expect(await sendReviewAsk(db, evening, okFetch(calls))).toEqual([])
    await db.run("INSERT INTO settings (key, value) VALUES ('review_url', 'https://g.page/r/example/review') ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    expect(await sendReviewAsk(db, new Date('2026-12-28T17:05:00Z'), okFetch(calls))).toEqual([])
    expect(await sendReviewAsk(db, new Date('2026-12-29T09:00:00Z'), okFetch(calls))).toEqual([])
    expect(await sendReviewAsk(db, evening, okFetch(calls))).toEqual([{ tripId: TRIP_ID, sent: 1, failed: 0, gone: 0 }])
    expect(await sendReviewAsk(db, new Date('2026-12-29T17:40:00Z'), okFetch(calls))).toEqual([])
    expect(calls).toHaveLength(1)
  })

  test('cancelled bookings are not asked for a review', async () => {
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/r2'), bookingId, NOW)
    await db.run("INSERT INTO settings (key, value) VALUES ('review_url', 'https://g.page/r/example/review') ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", bookingId)
    const calls: string[] = []
    const out = await sendReviewAsk(db, new Date('2026-12-29T17:05:00Z'), okFetch(calls))
    expect(calls).toHaveLength(0)
    expect(out.every((r) => r.sent === 0)).toBe(true)
  })
})
