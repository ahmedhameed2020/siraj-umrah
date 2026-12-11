import { beforeEach, describe, expect, test } from 'vitest'
import { createDb, type Db } from '@/lib/db'
import { counted, digestText, isDigestHour, sendMorningDigest } from '@/lib/digest'
import { DEFAULT_PREFS, assignTask, markAllRead, savePrefs } from '@/lib/inbox'
import type { PushSub } from '@/lib/push'
import { createBooking } from '@/lib/registration'
import { addStaff, createFirstAdmin } from '@/lib/staff'
import { saveStaffSubscription } from '@/lib/staffPush'
import { migratedD1 } from './helpers/d1'
import { registration } from './helpers/fixtures'

// 05:00 UTC is 08:00 in Qatar.
const EIGHT = new Date('2026-12-07T05:00:00Z')
let db: Db
let adminId: string
let desk: string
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

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  adminId = a.id
  const d = await addStaff(db, { name: 'المكتب', email: 'desk@example.com', role: 'booking', password: 'a-long-passphrase' }, adminId)
  const s = await addStaff(db, { name: 'المشرف', email: 'sup@example.com', role: 'supervisor', password: 'a-long-passphrase' }, adminId)
  if (!d.ok || !s.ok) throw new Error('staff')
  desk = d.id
  // A new booking: one unread «booking.created» notice for the office; its payment hold ends two days later.
  const r = await createBooking(db, registration(), EIGHT)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/admin'), adminId, EIGHT)
  await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/desk'), desk, EIGHT)
  await saveStaffSubscription(db, await fakeSub('https://fcm.googleapis.com/fcm/send/sup'), s.id, EIGHT)
})

const sentOn = async (id: string) => (await db.first<{ d: string | null }>('SELECT digest_sent_on AS d FROM staff WHERE id = ?', id))!.d

describe('the digest hour', () => {
  test('is the hour that starts at 08:00 Qatar time', () => {
    expect(isDigestHour(EIGHT)).toBe(true)
    expect(isDigestHour(new Date('2026-12-07T05:59:00Z'))).toBe(true)
    expect(isDigestHour(new Date('2026-12-07T04:59:00Z'))).toBe(false)
    expect(isDigestHour(new Date('2026-12-07T06:00:00Z'))).toBe(false)
    expect(isDigestHour(new Date('2026-12-07T08:00:00Z'))).toBe(false)
  })

  test('outside it nothing is sent or marked', async () => {
    const { urls, fetcher } = recorder()
    expect(await sendMorningDigest(db, new Date('2026-12-07T06:00:00Z'), fetcher)).toBeNull()
    expect(urls).toEqual([])
    expect(await sentOn(adminId)).toBeNull()
  })
})

describe('sendMorningDigest', () => {
  test('one push to each office member with something waiting; never the supervisor', async () => {
    const { urls, fetcher } = recorder()
    const out = (await sendMorningDigest(db, EIGHT, fetcher))!
    expect(urls.sort()).toEqual(['https://fcm.googleapis.com/fcm/send/admin', 'https://fcm.googleapis.com/fcm/send/desk'])
    expect(out.sent.map((s) => s.text)).toEqual(['صباح الخير — إشعار واحد جديد', 'صباح الخير — إشعار واحد جديد'])
    expect(await sentOn(adminId)).toBe('2026-12-07')
    expect(await sentOn(desk)).toBe('2026-12-07')
  })

  test('once a day: a second run that hour sends nothing, the next morning sends again', async () => {
    await sendMorningDigest(db, EIGHT, recorder().fetcher)
    const again = recorder()
    await sendMorningDigest(db, new Date('2026-12-07T05:30:00Z'), again.fetcher)
    expect(again.urls).toEqual([])
    const tomorrow = recorder()
    await sendMorningDigest(db, new Date('2026-12-08T05:00:00Z'), tomorrow.fetcher)
    expect(tomorrow.urls).toHaveLength(2)
    expect(await sentOn(adminId)).toBe('2026-12-08')
  })

  test('respects «ملخص الصباح» being off', async () => {
    await savePrefs(db, desk, { ...DEFAULT_PREFS, digest: false })
    const { urls, fetcher } = recorder()
    const out = (await sendMorningDigest(db, EIGHT, fetcher))!
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/admin'])
    expect(out.skipped).toContain(desk)
  })

  test('nothing waiting, nothing sent — but the day is still marked', async () => {
    await markAllRead(db, { id: adminId, role: 'admin' }, EIGHT)
    const { urls, fetcher } = recorder()
    const out = (await sendMorningDigest(db, EIGHT, fetcher))!
    expect(urls).toEqual(['https://fcm.googleapis.com/fcm/send/desk'])
    expect(out.skipped).toContain(adminId)
    expect(await sentOn(adminId)).toBe('2026-12-07')
  })

  test('marks the day even for someone with no phone', async () => {
    await db.run('DELETE FROM push_subscriptions WHERE staff_id = ?', desk)
    await sendMorningDigest(db, EIGHT, recorder().fetcher)
    expect(await sentOn(desk)).toBe('2026-12-07')
  })

  test('counts tasks and what is handed to me, and prunes stale hand-overs', async () => {
    const nextDay = new Date('2026-12-08T05:00:00Z') // the payment hold now ends within a day
    expect(await assignTask(db, `hold:${bookingId}`, desk, { id: adminId, role: 'admin' }, '', nextDay)).toEqual({ ok: true })
    await db.run(`INSERT INTO task_assignments (task_key, assigned_to, assigned_by, at) VALUES ('doc:gone', ?, ?, ?)`, desk, adminId, nextDay.toISOString())
    const out = (await sendMorningDigest(db, nextDay, recorder().fetcher))!
    expect(out.pruned).toBe(1)
    expect(await db.all('SELECT task_key FROM task_assignments')).toEqual([{ task_key: `hold:${bookingId}` }])
    expect(out.sent.find((s) => s.staffId === desk)!.text).toBe('صباح الخير — مهلة دفع واحدة · مهمة واحدة مسندة إليك · إشعار واحد جديد')
    expect(out.sent.find((s) => s.staffId === adminId)!.text).toBe('صباح الخير — مهلة دفع واحدة · إشعار واحد جديد')
  })
})

describe('the digest text', () => {
  test('Arabic counting: one, two, 3–10, 11–99, hundreds', () => {
    const f = { one: 'مستند واحد', two: 'مستندان', few: 'مستندات', many: 'مستندًا', hundred: 'مستند' }
    expect(counted(1, f)).toBe('مستند واحد')
    expect(counted(2, f)).toBe('مستندان')
    expect(counted(3, f)).toBe('3 مستندات')
    expect(counted(10, f)).toBe('10 مستندات')
    expect(counted(11, f)).toBe('11 مستندًا')
    expect(counted(100, f)).toBe('100 مستند')
    expect(counted(103, f)).toBe('103 مستندات')
  })

  test('only the parts that are not zero', () => {
    expect(digestText({ tasks: 5, mine: 1, unread: 0, byKind: { lost: 0, doc: 3, hold: 2, quote: 0, passport: 0, receipt: 0 } }))
      .toBe('صباح الخير — 3 مستندات للمراجعة · مهلتا دفع · مهمة واحدة مسندة إليك')
    expect(digestText({ tasks: 0, mine: 0, unread: 0, byKind: { lost: 0, doc: 0, hold: 0, quote: 0, passport: 0, receipt: 0 } })).toBeNull()
  })
})
