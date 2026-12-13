import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, deleteBooking, recordPayment } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { confirmation, originalsReceipt, receiveOriginals, recordRefund, refundReceipt, returnOriginal, statement, verifyPaper, voucherBook } from '@/lib/papers'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-03T08:00:00Z')
const later = (h: number) => new Date(NOW.getTime() + h * 3600_000)
let db: Db
let staff: string
let bookingId: string
let pilgrims: { id: string }[]

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staff = admin.id
  const r = await createBooking(db, registration({ companions: [person({ name_ar: 'سارة علي', name_en: 'Sara Ali', relation: 'زوجة', gender: 'female', passport_no: 'B7654321', qid: '29081800456', phone: undefined })] }), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId; pilgrims = r.pilgrims
})

describe('confirmation', () => {
  test('lists the booking, the trip and every traveller', async () => {
    const c = (await confirmation(db, bookingId))!
    expect(c.booking.number).toMatch(/^SH-1218-\d{3}$/)
    expect(c.trip.name).toBeTruthy()
    expect(c.people.map((p) => p.name_ar)).toEqual(['محمد أحمد عبد الله', 'سارة علي'])
    expect(c.people[0]).toHaveProperty('passport_no')
    expect(c.total).toBe(2050)
  })
})

describe('refunds', () => {
  test('refunds what was paid, never more, with a numbered receipt', async () => {
    await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    await cancelBooking(db, bookingId, staff, 'ظرف عائلي')
    expect(await recordRefund(db, bookingId, { amount: 600, method: 'cash' }, staff, later(1))).toEqual({ ok: false, error: 'too_much' })
    const r = await recordRefund(db, bookingId, { amount: 300, method: 'transfer', note: 'خصم 200 رسوم' }, staff, later(1))
    if (!r.ok) throw new Error(r.error)
    const second = await recordRefund(db, bookingId, { amount: 200, method: 'cash' }, staff, later(2))
    expect(second.ok).toBe(true)
    expect(await recordRefund(db, bookingId, { amount: 1, method: 'cash' }, staff, later(3))).toEqual({ ok: false, error: 'too_much' })
    const receipt = (await refundReceipt(db, r.id))!
    expect(receipt).toMatchObject({ amount: 300, method: 'transfer', note: 'خصم 200 رسوم', paid: 500, refunded_so_far: 300 })
    expect(receipt.number).toMatch(/-R1$/)
    expect(await db.first(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'booking.refund'`)).toEqual({ n: 2 })
  })

  test('refuses a bad amount or method', async () => {
    await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    expect(await recordRefund(db, bookingId, { amount: 0, method: 'cash' }, staff, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await recordRefund(db, bookingId, { amount: 10, method: 'cheque' as 'cash' }, staff, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(await recordRefund(db, 'nope', { amount: 10, method: 'cash' }, staff, NOW)).toEqual({ ok: false, error: 'not_found' })
  })
})

describe('statement', () => {
  test('every payment and refund in order, with what is left to pay', async () => {
    await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    await recordPayment(db, bookingId, 1000, 'fawran', staff, later(24))
    const s = (await statement(db, bookingId))!
    expect(s.entries.map((e) => [e.kind, e.amount, e.number.split('-').at(-1)])).toEqual([['payment', 500, '1'], ['payment', 1000, '2']])
    expect(s).toMatchObject({ total: 2050, paid: 1500, refunded: 0, remaining: 550 })
  })
})

describe('originals', () => {
  test('the office notes the papers it takes, and their return', async () => {
    const ids = await receiveOriginals(db, bookingId, [{ pilgrimId: pilgrims[0].id, kind: 'passport' }, { pilgrimId: pilgrims[1].id, kind: 'passport' }, { pilgrimId: pilgrims[1].id, kind: 'other', detail: 'شهادة تطعيم' }], staff, NOW)
    expect(ids).toHaveLength(3)
    await returnOriginal(db, bookingId, ids[0], staff, later(48))
    const r = (await originalsReceipt(db, bookingId))!
    expect(r.items.map((i) => [i.name_ar, i.kind, i.detail, !!i.returned_at])).toEqual([
      ['محمد أحمد عبد الله', 'passport', null, true], ['سارة علي', 'passport', null, false], ['سارة علي', 'other', 'شهادة تطعيم', false],
    ])
    expect(r.held).toBe(2)
  })

  test('only pilgrims of this booking, and a returned paper is not returned twice', async () => {
    const other = await createBooking(db, registration({ lead: person({ passport_no: 'Z9999999', qid: '28581800777' }) }), NOW)
    if (!other.ok) throw new Error('other')
    expect(await receiveOriginals(db, bookingId, [{ pilgrimId: other.pilgrims[0].id, kind: 'passport' }], staff, NOW)).toEqual([])
    const [id] = await receiveOriginals(db, bookingId, [{ pilgrimId: pilgrims[0].id, kind: 'passport' }], staff, NOW)
    expect(await returnOriginal(db, bookingId, id, staff, NOW)).toBe(true)
    expect(await returnOriginal(db, bookingId, id, staff, NOW)).toBe(false)
  })

  test('a booking holding originals cannot be deleted', async () => {
    await receiveOriginals(db, bookingId, [{ pilgrimId: pilgrims[0].id, kind: 'passport' }], staff, NOW)
    expect(await deleteBooking(db, bookingId, staff)).toEqual({ ok: false, error: 'has_originals' })
  })
})

describe('money totals', () => {
  test('what was refunded is not counted as collected', async () => {
    const { tripStats } = await import('@/lib/admin')
    const { TRIP_ID } = await import('./helpers/fixtures')
    await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    await recordRefund(db, bookingId, { amount: 100, method: 'cash' }, staff, NOW)
    expect((await tripStats(db, TRIP_ID)).collected).toBe(400)
  })
})

describe('verifying a paper from its QR', () => {
  test('a payment receipt is valid with its amount and a masked name', async () => {
    const paid = await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    if (!paid.ok) throw new Error('pay')
    const pay = (await db.first<{ id: string }>('SELECT id FROM payments WHERE booking_id = ?', bookingId))!
    const v = (await verifyPaper(db, 'r', pay.id))!
    expect(v).toMatchObject({ title: 'سند قبض', amount: 500, state: 'valid' })
    expect(v.number).toMatch(/-1$/)
    expect(v.name).toBe('محمد أ. ع.')
  })

  test('a cancelled booking shows its confirmation as cancelled', async () => {
    await cancelBooking(db, bookingId, staff, 'ظرف')
    expect((await verifyPaper(db, 'c', bookingId))!).toMatchObject({ title: 'تأكيد حجز', state: 'cancelled' })
  })

  test('an unknown paper or kind finds nothing', async () => {
    expect(await verifyPaper(db, 'r', 'no-such-id')).toBeNull()
    expect(await verifyPaper(db, 'x', bookingId)).toBeNull()
  })

  test('a refund receipt and an originals receipt verify', async () => {
    await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    const r = await recordRefund(db, bookingId, { amount: 100, method: 'cash' }, staff, later(1))
    if (!r.ok) throw new Error(r.error)
    expect((await verifyPaper(db, 'f', r.id))!).toMatchObject({ title: 'سند صرف', amount: 100, state: 'valid' })
    await receiveOriginals(db, bookingId, [{ pilgrimId: pilgrims[0].id, kind: 'passport' }], staff, NOW)
    expect((await verifyPaper(db, 'o', bookingId))!).toMatchObject({ title: 'إيصال استلام مستندات', state: 'valid', held: 1 })
  })
})

describe('a companion with papers at the office', () => {
  test('is not removed while the office holds their originals', async () => {
    const { removeCompanion } = await import('@/lib/companions')
    await receiveOriginals(db, bookingId, [{ pilgrimId: pilgrims[1].id, kind: 'passport' }], staff, NOW)
    const fakeBucket = { delete: async () => {} } as unknown as Parameters<typeof removeCompanion>[1]
    expect(await removeCompanion(db, fakeBucket, pilgrims[1].id, staff, 'أُلغي سفرها')).toEqual({ ok: false, error: 'has_originals' })
  })
})

describe('the voucher book', () => {
  test('every payment is a receipt voucher and every refund a payment voucher, numbered as on the statement', async () => {
    await recordPayment(db, bookingId, 500, 'cash', staff, NOW)
    await recordPayment(db, bookingId, 300, 'fawran', staff, later(1))
    const r = await recordRefund(db, bookingId, { amount: 100, method: 'cash' }, staff, later(2))
    if (!r.ok) throw new Error(r.error)
    const [v, s] = [(await voucherBook(db, bookingId))!, (await statement(db, bookingId))!]
    expect(v.receipts.map((x) => x.number)).toEqual(s.entries.filter((e) => e.kind === 'payment').map((e) => e.number))
    expect(v.refunds.map((x) => x.number)).toEqual(s.entries.filter((e) => e.kind === 'refund').map((e) => e.number))
    expect(v.receipts.map((x) => x.amount)).toEqual([500, 300])
    expect(v.refunds[0]).toMatchObject({ amount: 100, refunded_so_far: 100 })
  })

  test('an unknown booking has no voucher book', async () => {
    expect(await voucherBook(db, 'no-such-booking')).toBeNull()
  })
})
