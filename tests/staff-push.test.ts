import { beforeEach, describe, expect, test } from 'vitest'
import type { Role } from '@/lib/auth'
import { createDb, type Db } from '@/lib/db'
import { savePrefs, DEFAULT_PREFS } from '@/lib/inbox'
import { PUSH_TEMPLATES, pushRecipients, saveSubscription, sendToTrip, type PushSub } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { addStaff, changePassword, createFirstAdmin, resetStaffPassword, setStaffActive } from '@/lib/staff'
import { notifyStaff, pushAssigned, pushNewNotices, removeStaffDevices, saveStaffSubscription, staffDeviceCount } from '@/lib/staffPush'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

const NOW = new Date('2026-12-07T08:00:00Z')
let db: Db
let adminId: string
let bookingStaff: string
let supervisor: string
let bookingId: string
let tripId: string

async function fakeSub(endpoint: string): Promise<PushSub> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64url')
  return { endpoint, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } }
}

/** A push service stand-in that records which endpoints were sent to. */
function recorder(status: (url: string) => number = () => 201) {
  const urls: string[] = []
  const fetcher = async (url: string) => { urls.push(url); return new Response(null, { status: status(url) }) }
  return { urls, fetcher }
}

async function staffOf(role: Role, email: string) {
  const r = await addStaff(db, { name: `موظف ${role}`, email, role, password: 'a-long-passphrase' }, adminId)
  if (!r.ok) throw new Error('staff')
  return r.id
}

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  adminId = a.id
  bookingStaff = await staffOf('booking', 'desk@example.com')
  supervisor = await staffOf('supervisor', 'sup@example.com')
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  tripId = (await db.first<{ trip_id: string }>('SELECT trip_id FROM bookings WHERE id = ?', bookingId))!.trip_id
  await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/admin'), adminId, NOW)
  await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/desk'), bookingStaff, NOW)
  await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/sup'), supervisor, NOW)
  await saveSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/pilgrim'), bookingId, NOW)
})

describe('saving a staff phone', () => {
  test('stores the staff member and no booking; refuses a bad subscription', async () => {
    expect(await db.first('SELECT staff_id, booking_id FROM push_subscriptions WHERE endpoint = ?', 'https://fcm.googleapis.com/fcm/send/desk'))
      .toEqual({ staff_id: bookingStaff, booking_id: null })
    expect(await saveStaffSubscription(db, await fakeSub('http://push.example.com/x'), adminId, NOW)).toBe(false)
    expect(await saveStaffSubscription(db, { endpoint: 'https://x.example/a', keys: { p256dh: '', auth: '' } }, adminId, NOW)).toBe(false)
    expect(await staffDeviceCount(db, adminId)).toBe(1)
  })

  test('the same browser saved as a staff phone belongs to staff only from then on', async () => {
    const sub = await fakeSub('https://fcm.googleapis.com/fcm/send/shared')
    await saveSubscription(db, sub, bookingId, NOW)
    await saveStaffSubscription(db, sub, adminId, NOW)
    expect(await db.first('SELECT staff_id, booking_id FROM push_subscriptions WHERE endpoint = ?', sub.endpoint)).toEqual({ staff_id: adminId, booking_id: null })
    expect(await staffDeviceCount(db, adminId)).toBe(2)
  })
})

describe('notifyStaff', () => {
  test('a new document reaches the office phones only — not the supervisor, not the pilgrim', async () => {
    const { urls, fetcher } = recorder()
    const r = await notifyStaff(db, 'document.uploaded', bookingId, 'رفع جواز · محمد', NOW, fetcher)
    expect(r).toEqual({ sent: 2, failed: 0, gone: 0 })
    expect(urls.sort()).toEqual(['https://fcm.googleapis.com/fcm/send/admin', 'https://fcm.googleapis.com/fcm/send/desk'])
  })

  test('money goes to the admin only; booking staff never get payment.recorded', async () => {
    const { urls, fetcher } = recorder()
    await notifyStaff(db, 'payment.recorded', bookingId, 'دفعة 500 ر.ق', NOW, fetcher)
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/admin'])
  })

  test('respects each person\'s switch for that kind', async () => {
    await savePrefs(db, bookingStaff, { ...DEFAULT_PREFS, push: { ...DEFAULT_PREFS.push, docs: false } })
    const { urls, fetcher } = recorder()
    await notifyStaff(db, 'document.reuploaded', bookingId, 'أعاد رفع', NOW, fetcher)
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/admin'])
    const second = recorder()
    await notifyStaff(db, 'booking.created', bookingId, 'حجز جديد', NOW, second.fetcher)
    expect(second.urls.sort()).toEqual(['https://fcm.googleapis.com/fcm/send/admin', 'https://fcm.googleapis.com/fcm/send/desk'])
  })

  test('a deactivated colleague gets nothing', async () => {
    await db.run('UPDATE staff SET active = 0 WHERE id = ?', bookingStaff)
    const { urls, fetcher } = recorder()
    await notifyStaff(db, 'booking.created', bookingId, 'حجز جديد', NOW, fetcher)
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/admin'])
  })

  test('drops a phone the push service says is gone', async () => {
    const { fetcher } = recorder((u) => (u.endsWith('/desk') ? 410 : 201))
    expect(await notifyStaff(db, 'booking.created', bookingId, 'حجز جديد', NOW, fetcher)).toEqual({ sent: 1, failed: 0, gone: 1 })
    expect(await staffDeviceCount(db, bookingStaff)).toBe(0)
  })

  test('never throws', async () => {
    const broken: Db = { ...db, all: async () => { throw new Error('db down') } }
    const err = console.error
    console.error = () => {}
    try {
      await expect(notifyStaff(broken, 'booking.created', bookingId, 'x', NOW)).resolves.toEqual({ sent: 0, failed: 0, gone: 0 })
      await expect(pushAssigned(broken, adminId, 'doc:x', 'أحمد', NOW)).resolves.toEqual({ sent: 0, failed: 0, gone: 0 })
    } finally { console.error = err }
  })
})

describe('pushAssigned', () => {
  test('reaches only the assignee\'s phones, and only if they want it', async () => {
    const { urls, fetcher } = recorder()
    expect(await pushAssigned(db, bookingStaff, 'doc:abc', 'المدير', NOW, fetcher)).toEqual({ sent: 1, failed: 0, gone: 0 })
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/desk'])
    await savePrefs(db, bookingStaff, { ...DEFAULT_PREFS, push: { ...DEFAULT_PREFS.push, assigned: false } })
    const second = recorder()
    expect(await pushAssigned(db, bookingStaff, 'doc:abc', 'المدير', NOW, second.fetcher)).toEqual({ sent: 0, failed: 0, gone: 0 })
    expect(second.urls).toEqual([])
  })
})

describe('pilgrim and staff phones stay apart', () => {
  test('trip sends never reach a staff phone, even one with a booking on its row', async () => {
    await db.run("UPDATE push_subscriptions SET booking_id = ? WHERE endpoint = 'https://fcm.googleapis.com/fcm/send/admin'", bookingId)
    expect((await pushRecipients(db, tripId)).map((r) => r.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/pilgrim'])
    const { urls, fetcher } = recorder()
    await sendToTrip(db, { id: adminId }, { tripId, ...PUSH_TEMPLATES.miqat }, NOW, fetcher)
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/pilgrim'])
  })
})

describe('pushing the notices an action just wrote', () => {
  test('sends only notices newer than the mark, to the staff who may see them', async () => {
    const mark = '2000-01-01T00:00:00.000Z'
    const { urls, fetcher } = recorder()
    const n = await pushNewNotices(db, [bookingId], mark, NOW, fetcher)
    expect(n).toBe(1) // the booking.created notice written by createBooking
    expect(urls.sort()).toEqual(['https://fcm.googleapis.com/fcm/send/admin', 'https://fcm.googleapis.com/fcm/send/desk'])
    const later = recorder()
    expect(await pushNewNotices(db, [bookingId], '2999-01-01T00:00:00.000Z', NOW, later.fetcher)).toBe(0)
    expect(later.urls).toEqual([])
  })
})

describe('staff devices end with the access that registered them', () => {
  test('sign-out forgets only this browser; the other devices keep their notices', async () => {
    const before = await staffDeviceCount(db, bookingStaff)
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/laptop'), bookingStaff, NOW)
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/phone'), bookingStaff, NOW)
    await removeStaffDevices(db, bookingStaff, 'https://fcm.googleapis.com/fcm/send/laptop')
    expect(await staffDeviceCount(db, bookingStaff)).toBe(before + 1)
    // No endpoint sent (no service worker): nothing is removed.
    await removeStaffDevices(db, bookingStaff, '')
    expect(await staffDeviceCount(db, bookingStaff)).toBe(before + 1)
  })

  test('another member cannot remove a device by naming its endpoint', async () => {
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/theirs'), bookingStaff, NOW)
    const before = await staffDeviceCount(db, bookingStaff)
    await removeStaffDevices(db, supervisor, 'https://fcm.googleapis.com/fcm/send/theirs')
    expect(await staffDeviceCount(db, bookingStaff)).toBe(before)
  })

  test('a password change, a reset and a deactivation forget every device', async () => {
    const id = await staffOf('booking', 'devices@siraj.qa')
    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/a'), id, NOW)
    expect(await changePassword(db, id, 'a-long-passphrase', 'another-long-pass')).toEqual({ ok: true })
    expect(await staffDeviceCount(db, id)).toBe(0)

    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/b'), id, NOW)
    expect(await resetStaffPassword(db, id, 'a-new-start-pass', adminId)).toEqual({ ok: true })
    expect(await staffDeviceCount(db, id)).toBe(0)

    await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/c'), id, NOW)
    expect(await setStaffActive(db, id, false, adminId)).toEqual({ ok: true })
    expect(await setStaffActive(db, id, true, adminId)).toEqual({ ok: true })
    expect(await staffDeviceCount(db, id)).toBe(0)
  })
})
