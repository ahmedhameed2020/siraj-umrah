import { beforeEach, describe, expect, test } from 'vitest'
import { recordPayment } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { saveDocument } from '@/lib/documents'
import type { BucketLike } from '@/lib/env'
import { MESSAGE_KEYS, getTemplates, renderTemplate, resetTemplate, saveTemplate, whatsappLink } from '@/lib/messages'
import { listNotifications, markNotificationsSeen, tripAlerts, unreadNotifications } from '@/lib/notifications'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-01T10:00:00Z')
const bucket: BucketLike = { put: async () => {}, get: async () => null, delete: async () => {} }
let db: Db
let staffId: string
let booking: Extract<Awaited<ReturnType<typeof createBooking>>, { ok: true }>

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'a@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staffId = admin.id
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error(r.error)
  booking = r
})

describe('staff notifications', () => {
  test('a new booking tells the staff who booked and for how many', async () => {
    const list = await listNotifications(db)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'booking.created', booking_id: booking.bookingId, number: 'SH-1218-001' })
    expect(list[0].text).toContain('محمد أحمد عبد الله')
  })
  test('a refused booking leaves no notification', async () => {
    await createBooking(db, registration(), NOW) // same passport again
    expect(await listNotifications(db)).toHaveLength(1)
  })
  test('an uploaded document is announced', async () => {
    await saveDocument(db, bucket, { bookingId: booking.bookingId, accessCode: booking.accessCode, pilgrimId: booking.pilgrims[0].id, kind: 'passport', bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]) }, NOW)
    const list = await listNotifications(db)
    expect(list.map((n) => n.kind)).toContain('document.uploaded')
    expect(list.find((n) => n.kind === 'document.uploaded')?.text).toContain('صورة الجواز')
  })
  test('everything is unread until the staff member opens the list', async () => {
    expect(await unreadNotifications(db, staffId)).toBe(1)
    await markNotificationsSeen(db, staffId, new Date(Date.now() + 1000))
    expect(await unreadNotifications(db, staffId)).toBe(0)
  })
})

describe('tripAlerts', () => {
  test('lists unpaid bookings whose deadline is within a day, and passports that expire too soon', async () => {
    const soon = await createBooking(db, registration({ lead: person({ name_ar: 'خالد', passport_no: passportNo(2), passport_expiry: '2027-03-01' }) }), new Date(NOW.getTime() - 30 * 3600_000))
    if (!soon.ok) throw new Error('soon')
    const alerts = await tripAlerts(db, TRIP_ID, NOW)
    expect(alerts.expiring.map((b) => b.id)).toEqual([soon.bookingId])
    expect(alerts.passports.map((p) => p.name_ar)).toEqual(['خالد'])
  })
  test('a booking with a deposit is not chased for its deadline', async () => {
    const soon = await createBooking(db, registration({ lead: person({ passport_no: passportNo(2) }) }), new Date(NOW.getTime() - 30 * 3600_000))
    if (!soon.ok) throw new Error('soon')
    await recordPayment(db, soon.bookingId, 100, 'cash', staffId, NOW)
    expect((await tripAlerts(db, TRIP_ID, NOW)).expiring).toEqual([])
  })
})

describe('message templates', () => {
  test('fills in the pilgrim details and leaves unknown words alone', () => {
    expect(renderTemplate('السلام عليكم {الاسم}، حجزك {رقم_الحجز}. {شيء_آخر}', { 'الاسم': 'محمد', 'رقم_الحجز': 'SH-1218-001' }))
      .toBe('السلام عليكم محمد، حجزك SH-1218-001. {شيء_آخر}')
  })
  test('every message has built-in wording until the campaign changes it', async () => {
    const templates = await getTemplates(db)
    expect(templates.map((t) => t.key)).toEqual(MESSAGE_KEYS)
    expect(templates.every((t) => t.body.length > 20 && !t.custom)).toBe(true)
  })
  test('an admin rewrites a message and can go back to the built-in wording', async () => {
    expect(await saveTemplate(db, 'pay_reminder', 'تذكير: المتبقي {المتبقي} ريال', staffId)).toEqual({ ok: true })
    expect((await getTemplates(db)).find((t) => t.key === 'pay_reminder')).toMatchObject({ body: 'تذكير: المتبقي {المتبقي} ريال', custom: true })
    expect(await resetTemplate(db, 'pay_reminder')).toEqual({ ok: true })
    expect((await getTemplates(db)).find((t) => t.key === 'pay_reminder')?.custom).toBe(false)
  })
  test('an empty message, a huge one or an unknown key is refused', async () => {
    expect(await saveTemplate(db, 'pay_reminder', '  ', staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await saveTemplate(db, 'pay_reminder', 'x'.repeat(1201), staffId)).toEqual({ ok: false, error: 'invalid' })
    expect(await saveTemplate(db, 'nonsense' as never, 'مرحبا', staffId)).toEqual({ ok: false, error: 'invalid' })
  })
  test('the review request after the trip carries the link and asks for an honest opinion, not stars', async () => {
    const review = (await getTemplates(db)).find((t) => t.key === 'review')!
    expect(review.name).toBe('طلب تقييم بعد الرحلة')
    expect(review.body).toContain('{رابط_التقييم}')
    expect(review.body).not.toMatch(/نجوم|5|جميل/)
  })
  test('the WhatsApp link carries the number without symbols and the text encoded', () => {
    expect(whatsappLink('+974 5550 0147', 'أهلًا بك')).toBe('https://wa.me/97455500147?text=' + encodeURIComponent('أهلًا بك'))
  })
})
