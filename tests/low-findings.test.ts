import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, reopenBooking, signOutAllDevices } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { checkCoupon, createCoupon } from '@/lib/discounts'
import { reviewDocument, saveDocumentAsStaff } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { forgiveHit, rateLimit } from '@/lib/guard'
import { GATES, reportLost, setGate } from '@/lib/lost'
import { safeBack } from '@/lib/lang'
import { getVapid, saveSubscription, validSubscription } from '@/lib/push'
import { referrerFor } from '@/lib/referrals'
import { createBooking } from '@/lib/registration'
import { changePassword, createFirstAdmin } from '@/lib/staff'
import { sessionStamp } from '@/lib/stamp'
import { checkVisa } from '@/lib/visa'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-05T08:00:00Z')
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} } as unknown as BucketLike
let db: Db
let admin: string
let n = 0
beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = a.id
})
const book = async (o: { phone?: string; coupon?: string; qid?: string } = {}, at = NOW) => {
  const r = await createBooking(db, registration({ lead: person({ passport_no: passportNo(++n), phone: o.phone ?? '+97455500147', qid: o.qid ?? `2848180${String(n).padStart(4, '0')}` }), coupon: o.coupon }), at)
  if (!r.ok) throw new Error(`booking: ${JSON.stringify(r)}`)
  return r
}
const fakeSub = (endpoint: string) => ({ endpoint, keys: { p256dh: 'BPublicKeyAAAA', auth: 'authAAAA' } })

describe('rate limits that count only some outcomes', () => {
  test('an attempt is counted up front and a forgiven one gives its place back', async () => {
    const limits = [{ minutes: 15, max: 2 }]
    expect((await rateLimit(db, 's', 'ip', 'k', NOW, limits)).ok).toBe(true)
    await forgiveHit(db, 's', 'ip', 'k', NOW)
    expect((await rateLimit(db, 's', 'ip', 'k', NOW, limits)).ok).toBe(true)
    expect((await rateLimit(db, 's', 'ip', 'k', NOW, limits)).ok).toBe(true)
    expect((await rateLimit(db, 's', 'ip', 'k', NOW, limits)).ok).toBe(false)
  })
})

describe('signing every phone out of a booking', () => {
  test('changes the session stamp and forgets the booking\'s push subscriptions', async () => {
    const b = await book()
    await saveSubscription(db, fakeSub('https://fcm.googleapis.com/fcm/send/a'), b.bookingId, NOW)
    const before = await sessionStamp(db, 'pilgrim', b.bookingId)
    expect(await signOutAllDevices(db, b.bookingId, admin)).toEqual({ ok: true })
    expect(await sessionStamp(db, 'pilgrim', b.bookingId)).not.toBe(before)
    expect(await db.first('SELECT COUNT(*) AS n FROM push_subscriptions')).toEqual({ n: 0 })
  })
})

describe('reviews land only on the file the reviewer saw', () => {
  test('a document replaced after the page loaded is not accepted unseen', async () => {
    const b = await book()
    const doc = await saveDocumentAsStaff(db, bucket, { pilgrimId: b.pilgrims[0].id, kind: 'passport', bytes: JPEG }, admin)
    if (!doc.ok) throw new Error('upload')
    await db.run(`UPDATE documents SET created_at = '2026-12-01T00:00:00.000Z' WHERE id = ?`, doc.id)
    expect(await reviewDocument(db, doc.id, 'accepted', admin, '', '2026-11-30T00:00:00.000Z')).toEqual({ ok: false, error: 'changed' })
    expect(await reviewDocument(db, doc.id, 'accepted', admin, '', '2026-12-01T00:00:00.000Z')).toEqual({ ok: true })
  })

  test('a visa image replaced after the page loaded is not marked matched', async () => {
    const b = await book()
    const doc = await saveDocumentAsStaff(db, bucket, { pilgrimId: b.pilgrims[0].id, kind: 'visa', bytes: JPEG }, admin)
    if (!doc.ok) throw new Error('upload')
    const all = { visa_no: '1', valid_from: '2026-12-01', valid_until: '2027-03-01', name_ok: true, passport_ok: true, nationality_ok: true, birth_ok: true, umrah_ok: true }
    expect(await checkVisa(db, b.pilgrims[0].id, all, admin, 'an-older-version')).toEqual({ ok: false, error: 'changed' })
    expect(await db.first('SELECT COUNT(*) AS n FROM visa_checks')).toEqual({ n: 0 })
  })
})

describe('language switch', () => {
  test('a path that only becomes //host once resolved goes home instead', () => {
    expect(safeBack('/.//evil.com', 'https://sirajumrah.com/lang')).toBe('/')
    expect(safeBack('/portal', 'https://sirajumrah.com/lang')).toBe('/portal')
  })
})

describe('push subscriptions', () => {
  test('only the browsers\' own push services are accepted', () => {
    for (const ok of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'])
      expect(validSubscription(fakeSub(ok))).not.toBeNull()
    for (const bad of ['https://evil.example/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x'])
      expect(validSubscription(fakeSub(bad))).toBeNull()
  })

  test('the key pair is stored as one row, and a pair saved the old way is kept', async () => {
    const pair = await getVapid(db)
    expect(await getVapid(db)).toEqual(pair)
    expect(await db.first(`SELECT COUNT(*) AS n FROM settings WHERE key = 'push_vapid'`)).toEqual({ n: 1 })
    const fresh = createDb(await migratedD1())
    await fresh.run(`INSERT INTO settings (key, value) VALUES ('push_vapid_public', 'PUB'), ('push_vapid_private', 'PRIV')`)
    expect(await getVapid(fresh)).toEqual({ publicKey: 'PUB', privateKey: 'PRIV' })
  })
})

describe('coupons', () => {
  test('the form\'s preview does not answer whether a phone has used a code', async () => {
    const c = await createCoupon(db, { code: 'ONCE', amount: '50' }, admin)
    if (!c.ok) throw new Error('coupon')
    await book({ coupon: 'ONCE' })
    const today = '2026-12-05'
    const full = await checkCoupon(db, 'ONCE', { tripId: TRIP_ID, phone: '+97455500147', total: 1000, today })
    const preview = await checkCoupon(db, 'ONCE', { tripId: TRIP_ID, phone: '+97455500147', total: 1000, today, skipPhone: true })
    expect(full).toEqual({ ok: false, reason: 'phone_used' })
    expect(preview.ok).toBe(true)
  })

  test('reopening a booking drops a coupon that has since been used up', async () => {
    const c = await createCoupon(db, { code: 'ONE', amount: '50', maxUses: '1' }, admin)
    if (!c.ok) throw new Error('coupon')
    const first = await book({ coupon: 'ONE' })
    expect(await db.first(`SELECT COUNT(*) AS n FROM booking_adjustments WHERE booking_id = ? AND kind = 'coupon'`, first.bookingId)).toEqual({ n: 1 })
    await cancelBooking(db, first.bookingId, admin, 'تجربة')
    await book({ coupon: 'ONE', phone: '+97433000001' })
    expect(await reopenBooking(db, first.bookingId, admin, NOW)).toEqual({ ok: true })
    expect(await db.first(`SELECT COUNT(*) AS n FROM booking_adjustments WHERE booking_id = ? AND kind = 'coupon'`, first.bookingId)).toEqual({ n: 0 })
    const row = await db.first<{ amount: number }>('SELECT amount FROM bookings WHERE id = ?', first.bookingId)
    expect(row!.amount).toBe(first.original)
  })
})

describe('invite code of a returning pilgrim', () => {
  test('a booking that only types a traveller\'s phone does not get that traveller\'s invite code', async () => {
    const travelled = await book({ qid: '28481800901' })
    await db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, travelled.bookingId)
    await db.run(`UPDATE trips SET depart_date = '2026-12-01' WHERE id = ?`, TRIP_ID)
    const later = new Date('2026-12-10T08:00:00Z')
    expect(await referrerFor(db, travelled.bookingId, later)).not.toBeNull()
    const stranger = await createBooking(db, registration({ lead: person({ passport_no: passportNo(++n), qid: '28481800902' }) }), NOW)
    if (!stranger.ok) throw new Error('booking')
    expect(await referrerFor(db, stranger.bookingId, later)).toBeNull()
    const same = await createBooking(db, registration({ lead: person({ passport_no: passportNo(++n), qid: '28481800901' }) }), NOW)
    if (!same.ok) throw new Error('booking')
    expect(await referrerFor(db, same.bookingId, later)).not.toBeNull()
  })
})

describe('changing the password', () => {
  test('wrong current passwords count against the login lock', async () => {
    for (let i = 0; i < 4; i++) expect(await changePassword(db, admin, 'wrong', 'a-new-long-passphrase')).toEqual({ ok: false, error: 'wrong' })
    expect(await changePassword(db, admin, 'wrong', 'a-new-long-passphrase')).toEqual({ ok: false, error: 'locked' })
    expect(await changePassword(db, admin, 'a-long-passphrase', 'a-new-long-passphrase')).toEqual({ ok: false, error: 'locked' })
  })
})

describe('«تُهت؟» after the booking is cancelled', () => {
  test('cancelling closes the open alert, and a gate sent afterwards raises no one', async () => {
    const b = await book()
    const during = new Date('2026-12-20T08:00:00Z')
    const r = await reportLost(db, b.bookingId, {}, during)
    if (!r.ok) throw new Error(`lost ${r.error}`)
    expect(await setGate(db, b.bookingId, GATES.makkah[0], during)).toBe(true)
    await cancelBooking(db, b.bookingId, admin, 'تجربة')
    expect(await db.first('SELECT resolved_at IS NOT NULL AS closed FROM lost_alerts WHERE id = ?', r.id)).toEqual({ closed: 1 })
    expect(await setGate(db, b.bookingId, GATES.makkah[1], during)).toBe(false)
  })
})

describe('replaced document files', () => {
  test('are deleted from storage 30 days after they were replaced, once, and never while still in use', async () => {
    const { purgeRetiredFiles } = await import('@/lib/documents')
    const b = await book()
    const removed: string[] = []
    const store: BucketLike = { put: async () => {}, get: async () => null, delete: async (key: string) => { removed.push(key) } } as unknown as BucketLike
    const first = await saveDocumentAsStaff(db, store, { pilgrimId: b.pilgrims[0].id, kind: 'passport', bytes: JPEG }, admin)
    if (!first.ok) throw new Error('upload')
    const oldKey = (await db.first<{ r2_key: string }>('SELECT r2_key FROM documents WHERE id = ?', first.id))!.r2_key
    await saveDocumentAsStaff(db, store, { pilgrimId: b.pilgrims[0].id, kind: 'passport', bytes: JPEG }, admin)
    const retiredAt = (await db.first<{ created_at: string }>(`SELECT created_at FROM audit_log WHERE action = 'file.retired'`))!.created_at
    const at = (days: number) => new Date(Date.parse(retiredAt) + days * 86_400_000)

    expect(await purgeRetiredFiles(db, store, at(29))).toBe(0)
    expect(await purgeRetiredFiles(db, store, at(31))).toBe(1)
    expect(removed).toEqual([oldKey])
    expect(await purgeRetiredFiles(db, store, at(32))).toBe(0) // once

    // A file that a document points to again (a restore, say) is left alone.
    const current = (await db.first<{ r2_key: string }>('SELECT r2_key FROM documents WHERE id = ?', first.id))!.r2_key
    await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail, created_at) VALUES ('x', NULL, 'file.retired', 'pilgrim', 'p', ?, '2026-01-01T00:00:00.000Z')`, JSON.stringify({ key: current }))
    expect(await purgeRetiredFiles(db, store, at(40))).toBe(0)
    expect(removed).toEqual([oldKey])
  })
})
