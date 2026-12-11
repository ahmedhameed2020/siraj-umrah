import { beforeEach, describe, expect, test } from 'vitest'
import type { Role } from '@/lib/auth'
import { createDb, type Db } from '@/lib/db'
import { DEFAULT_PREFS, inboxCounts, listTasks, savePrefs } from '@/lib/inbox'
import {
  GATES, canReportLost, lostText, cityToday, closeByPilgrim, guardCard, openAlerts, purgeOldPositions, pushLost, recentResolved, reportLost,
  resolveLost, setGate, supervisorFor,
} from '@/lib/lost'
import { saveSubscription, type PushSub } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { addStaff, createFirstAdmin } from '@/lib/staff'
import { saveStaffSubscription } from '@/lib/staffPush'
import { saveDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { migratedD1 } from './helpers/d1'
import { passportNo, person, registration } from './helpers/fixtures'

const BOOKED = new Date('2026-12-05T08:00:00Z')
const NOW = new Date('2026-12-20T08:00:00Z') // 11:00 in Qatar, day 3 of a 18–23 December trip
const LATER = new Date('2026-12-20T09:00:00Z')
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} }

let db: Db
let adminId: string
let bookingId: string
let leadId: string
let wifeId: string
let tripId: string

async function fakeSub(endpoint: string): Promise<PushSub> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}
function recorder() {
  const urls: string[] = []
  const fetcher = async (url: string) => { urls.push(url); return new Response(null, { status: 201 }) }
  return { urls, fetcher }
}
let n = 0
async function staffOf(role: Role) {
  const r = await addStaff(db, { name: `موظف ${role} ${++n}`, email: `s${n}@example.com`, role, password: 'a-long-passphrase' }, adminId)
  if (!r.ok) throw new Error('staff')
  return r.id
}
const setTrip = (depart: string, ret: string) => db.run('UPDATE trips SET depart_date = ?, return_date = ? WHERE id = ?', depart, ret, tripId)

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  adminId = a.id
  const r = await createBooking(db, registration({
    lead: person({ name_ar: 'محمد أحمد', phone: '+97455500147' }),
    companions: [person({ name_ar: 'فاطمة علي', gender: 'female', passport_no: passportNo(7), relation: 'زوجة', phone: '' })],
  }), BOOKED)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  leadId = r.pilgrims[0].id
  wifeId = r.pilgrims[1].id
  tripId = (await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', bookingId))!.trip_id
  await setTrip('2026-12-18', '2026-12-23')
  await db.run(`INSERT INTO buses (trip_id, no, supervisor_name, supervisor_phone) VALUES (?, 2, 'أبو خالد', '+97455501111')`, tripId)
  await db.run('UPDATE pilgrims SET bus_no = 2 WHERE booking_id = ?', bookingId)
  await db.run(`INSERT OR REPLACE INTO settings (key, value) VALUES ('phone', '+97444440000')`)
})

describe('reporting', () => {
  test('refused before and after the trip, and for a booking with no live trip', async () => {
    await setTrip('2026-12-25', '2026-12-30')
    expect(await canReportLost(db, bookingId, NOW)).toEqual({ ok: false, error: 'not_during' })
    expect(await reportLost(db, bookingId, {}, NOW)).toEqual({ ok: false, error: 'not_during' })
    await setTrip('2026-12-10', '2026-12-15')
    expect(await reportLost(db, bookingId, {}, NOW)).toEqual({ ok: false, error: 'not_during' })
    await setTrip('2026-12-14', '2026-12-20') // the return day still counts
    expect((await canReportLost(db, bookingId, NOW)).ok).toBe(true)
    expect(await canReportLost(db, 'nope', NOW)).toEqual({ ok: false, error: 'no_trip' })
    await db.run(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, bookingId)
    expect(await canReportLost(db, bookingId, NOW)).toEqual({ ok: false, error: 'no_trip' })
    expect(await db.all('SELECT * FROM lost_alerts')).toHaveLength(0)
  })

  test('lists the travellers, lead first', async () => {
    expect(await canReportLost(db, bookingId, NOW)).toEqual({
      ok: true, tripId, pilgrims: [{ id: leadId, name: 'محمد أحمد' }, { id: wifeId, name: 'فاطمة علي' }],
    })
  })

  test('with coordinates, for a named traveller', async () => {
    const r = await reportLost(db, bookingId, { pilgrimId: wifeId, lat: 21.4225, lng: 39.8262, accuracy: 35 }, NOW)
    expect(r).toMatchObject({ ok: true, created: true })
    const [a] = await openAlerts(db)
    expect(a).toMatchObject({
      booking_id: bookingId, pilgrim_id: wifeId, name: 'فاطمة علي', phone: '+97455500147', trip_id: tripId, bus_no: 2,
      supervisor_name: 'أبو خالد', supervisor_phone: '+97455501111', lat: 21.4225, lng: 39.8262, accuracy: 35, gate: null,
      created_at: NOW.toISOString(), resolved_at: null,
    })
  })

  test('without coordinates defaults to the lead', async () => {
    const r = await reportLost(db, bookingId, {}, NOW)
    expect(r).toMatchObject({ ok: true, created: true })
    expect((await openAlerts(db))[0]).toMatchObject({ pilgrim_id: leadId, name: 'محمد أحمد', lat: null, lng: null, accuracy: null })
  })

  test('invalid coordinates or a stranger refused', async () => {
    for (const bad of [{ lat: 91, lng: 39 }, { lat: 21, lng: -181 }, { lat: 21 }, { lng: 39 }, { lat: 21, lng: 39, accuracy: -1 },
      { lat: Number.NaN, lng: 39 }, { accuracy: 10 }, { pilgrimId: 'someone-else' }]) {
      expect(await reportLost(db, bookingId, bad, NOW)).toEqual({ ok: false, error: 'invalid' })
    }
    expect(await db.all('SELECT * FROM lost_alerts')).toHaveLength(0)
  })

  test('a second press updates the same open alert and keeps the last position', async () => {
    const first = await reportLost(db, bookingId, { lat: 21.42, lng: 39.82, accuracy: 50 }, NOW)
    const second = await reportLost(db, bookingId, {}, LATER)
    if (!first.ok || !second.ok) throw new Error('report')
    expect(second).toEqual({ ok: true, id: first.id, created: false })
    expect(await openAlerts(db)).toHaveLength(1)
    expect((await openAlerts(db))[0]).toMatchObject({ lat: 21.42, updated_at: LATER.toISOString() })
    const third = await reportLost(db, bookingId, { lat: 21.5, lng: 39.9 }, LATER)
    expect((await openAlerts(db))[0]).toMatchObject({ lat: 21.5, lng: 39.9, accuracy: null })
    expect(third).toMatchObject({ created: false })
    // More than six hours later a new alert is raised.
    const late = await reportLost(db, bookingId, {}, new Date(NOW.getTime() + 7 * 3600_000))
    expect(late).toMatchObject({ ok: true, created: true })
  })
})

describe('gate, closing, resolving', () => {
  test('only a listed gate is accepted, and only on an open alert', async () => {
    expect(await setGate(db, bookingId, GATES.makkah[1], NOW)).toBe(false) // nothing open
    await reportLost(db, bookingId, {}, NOW)
    expect(await setGate(db, bookingId, 'باب وهمي', NOW)).toBe(false)
    expect(await setGate(db, bookingId, `${GATES.makkah[1]}`, LATER)).toBe(true)
    expect((await openAlerts(db))[0]).toMatchObject({ gate: 'باب الفتح', updated_at: LATER.toISOString() })
    expect(await setGate(db, bookingId, GATES.madinah[1], LATER)).toBe(true) // any city
  })

  test('the pilgrim closes their own alert', async () => {
    await reportLost(db, bookingId, {}, NOW)
    expect(await closeByPilgrim(db, bookingId, LATER)).toBe(true)
    expect(await openAlerts(db)).toHaveLength(0)
    expect((await recentResolved(db))[0]).toMatchObject({ resolved_at: LATER.toISOString(), resolved_by_name: null })
    expect(await closeByPilgrim(db, bookingId, LATER)).toBe(false)
  })

  test('staff resolve, with a note, logged once', async () => {
    const r = await reportLost(db, bookingId, {}, NOW)
    if (!r.ok) throw new Error('report')
    expect(await resolveLost(db, r.id, adminId, '  وجدناه عند باب الفتح ', LATER)).toBe(true)
    expect(await resolveLost(db, r.id, adminId, '', LATER)).toBe(false)
    expect(await resolveLost(db, 'nope', adminId, '', LATER)).toBe(false)
    expect((await recentResolved(db))[0]).toMatchObject({ id: r.id, resolved_by_name: 'المدير', note: 'وجدناه عند باب الفتح' })
    const log = await db.all<{ action: string; staff_id: string; entity_id: string }>(`SELECT action, staff_id, entity_id FROM audit_log WHERE action LIKE 'lost.%'`)
    expect(log).toEqual([{ action: 'lost.resolved', staff_id: adminId, entity_id: r.id }])
  })

  test('openAlerts filters by trip', async () => {
    await reportLost(db, bookingId, {}, NOW)
    expect(await openAlerts(db, tripId)).toHaveLength(1)
    expect(await openAlerts(db, 'other-trip')).toHaveLength(0)
  })
})

describe('whom to call', () => {
  test('the bus supervisor, else the campaign office', async () => {
    expect(await supervisorFor(db, bookingId)).toEqual({ name: 'أبو خالد', phone: '+97455501111' })
    await db.run('UPDATE pilgrims SET bus_no = NULL WHERE id = ?', wifeId)
    expect(await supervisorFor(db, bookingId, wifeId)).toEqual({ name: 'مكتب الحملة', phone: '+97444440000' })
    await db.run(`UPDATE buses SET supervisor_phone = '' WHERE trip_id = ?`, tripId)
    expect(await supervisorFor(db, bookingId)).toEqual({ name: 'مكتب الحملة', phone: '+97444440000' })
    await db.run(`DELETE FROM settings WHERE key = 'phone'`)
    expect(await supervisorFor(db, bookingId)).toBeNull()
  })

  test('guard card names the hotel and room of the traveller', async () => {
    await db.run(`INSERT INTO hotels (id, trip_id, city, name) VALUES ('h-mk', ?, 'makkah', 'فندق الصفوة')`, tripId)
    await db.run(`INSERT INTO hotels (id, trip_id, city, name) VALUES ('h-md', ?, 'madinah', 'فندق الأنصار')`, tripId)
    await db.run(`INSERT INTO rooms (id, trip_id, hotel_id, label, kind, capacity) VALUES ('r1', ?, 'h-mk', '1204', 'family', 4)`, tripId)
    await db.run(`INSERT INTO rooms (id, trip_id, hotel_id, label, kind, capacity) VALUES ('r2', ?, 'h-md', '305', 'family', 4)`, tripId)
    await db.run(`UPDATE pilgrims SET room_id = 'r1', madinah_room_id = 'r2' WHERE id = ?`, wifeId)
    const card = await guardCard(db, bookingId, wifeId)
    expect(card).toMatchObject({ name: 'فاطمة علي', hotel: expect.any(String), supervisor: { name: 'أبو خالد', phone: '+97455501111' }, office: '+97444440000' })
    expect(card.campaign).toBeTruthy()
    expect([['فندق الصفوة', '1204'], ['فندق الأنصار', '305']]).toContainEqual([card.hotel, card.room])
    const lead = await guardCard(db, bookingId)
    expect(lead).toMatchObject({ name: 'محمد أحمد', room: null })
  })

  test('cityToday follows the plan', async () => {
    // 18–23: day 1 bus, day 2 Makkah, day 4 Madinah (n-2), day 5 leave Makkah.
    expect(await cityToday(db, tripId, new Date('2026-12-18T08:00:00Z'))).toBeNull()
    expect(await cityToday(db, tripId, NOW)).toBe('makkah')
    expect(await cityToday(db, tripId, new Date('2026-12-21T08:00:00Z'))).toBe('madinah')
    expect(await cityToday(db, tripId, new Date('2026-12-30T08:00:00Z'))).toBeNull()
  })
})

describe('after the trip', () => {
  test('positions are cleared once the trip is more than a day home', async () => {
    await reportLost(db, bookingId, { lat: 21.42, lng: 39.82, accuracy: 20 }, NOW)
    expect(await purgeOldPositions(db, new Date('2026-12-24T08:00:00Z'))).toBe(0) // return day + 1
    expect(await purgeOldPositions(db, new Date('2026-12-25T08:00:00Z'))).toBe(1)
    expect(await db.first('SELECT lat, lng, accuracy, booking_id FROM lost_alerts')).toEqual({ lat: null, lng: null, accuracy: null, booking_id: bookingId })
    expect(await purgeOldPositions(db, new Date('2026-12-26T08:00:00Z'))).toBe(0)
  })
})

describe('inbox', () => {
  test('a lost pilgrim is the first task; supervisors get only lost tasks', async () => {
    const sup = { id: await staffOf('supervisor'), role: 'supervisor' as const }
    const clerk = { id: await staffOf('booking'), role: 'booking' as const }
    // An older office task (a document waiting) that would otherwise come first.
    const other = await createBooking(db, registration({ lead: person({ passport_no: passportNo(9), phone: '+97455509999' }) }), BOOKED)
    if (!other.ok) throw new Error('booking')
    const doc = await saveDocument(db, bucket, {
      bookingId: other.bookingId, accessCode: other.accessCode, pilgrimId: other.pilgrims[0].id, kind: 'passport', bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]),
    }, BOOKED)
    expect(doc.ok).toBe(true)

    expect(await listTasks(db, sup, NOW)).toEqual([])
    const r = await reportLost(db, bookingId, {}, NOW)
    if (!r.ok) throw new Error('report')
    await setGate(db, bookingId, 'باب الفتح', NOW)

    const tasks = await listTasks(db, clerk, NOW)
    expect(tasks[0]).toMatchObject({
      key: `lost:${r.id}`, kind: 'lost', title: 'معتمر تائه', href: '/admin/lost', phone: '+97455500147', detail: 'محمد أحمد · باص 2 · باب الفتح',
    })
    expect(tasks.some((t) => t.kind === 'doc')).toBe(true)
    expect((await listTasks(db, sup, NOW)).map((t) => t.kind)).toEqual(['lost'])
    expect(await inboxCounts(db, sup, NOW)).toEqual({ tasks: 1, mine: 0, unread: 0, byKind: { lost: 1, doc: 0, hold: 0, quote: 0, passport: 0, receipt: 0 } })
    expect((await inboxCounts(db, clerk, NOW)).byKind.lost).toBe(1)

    await resolveLost(db, r.id, sup.id, '', LATER)
    expect(await listTasks(db, sup, LATER)).toEqual([])
  })
})

describe('pushLost', () => {
  test('reaches every active staff phone, supervisors too, ignoring prefs; never pilgrims', async () => {
    const sup = await staffOf('supervisor')
    const clerk = await staffOf('booking')
    const gone = await staffOf('booking')
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/admin'), adminId, NOW)
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/sup'), sup, NOW)
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/desk'), clerk, NOW)
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/gone'), gone, NOW)
    await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/pilgrim'), bookingId, NOW)
    await db.run('UPDATE staff SET active = 0 WHERE id = ?', gone)
    const off = { ...DEFAULT_PREFS, push: { new_booking: false, docs: false, cancelled: false, money: false, assigned: false } }
    await savePrefs(db, clerk, off)

    const r = await reportLost(db, bookingId, {}, NOW)
    if (!r.ok) throw new Error('report')
    const { urls, fetcher } = recorder()
    expect(await pushLost(db, r.id, NOW, fetcher)).toEqual({ sent: 3, failed: 0, gone: 0 })
    expect(urls.sort()).toEqual(['https://fcm.googleapis.com/fcm/send/admin', 'https://fcm.googleapis.com/fcm/send/desk', 'https://fcm.googleapis.com/fcm/send/sup'])
    expect(lostText({ name: 'محمد أحمد', bus_no: 2, gate: null })).toBe('⚠️ معتمر تائه: محمد أحمد · باص 2')
    expect(lostText({ name: 'محمد أحمد', bus_no: 2, gate: 'باب الفتح' })).toBe('⚠️ معتمر تائه: محمد أحمد · باص 2 · باب الفتح')

    await resolveLost(db, r.id, adminId, '', LATER)
    expect(await pushLost(db, r.id, LATER, fetcher)).toEqual({ sent: 0, failed: 0, gone: 0 })
    expect(await pushLost(db, 'nope', LATER, fetcher)).toEqual({ sent: 0, failed: 0, gone: 0 })
  })
})
