import { beforeEach, describe, expect, test } from 'vitest'
import { getBookingDetail, recordPayment, setBookingAmount } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { bookingMoney } from '@/lib/money'
import { recordRefund, statement } from '@/lib/papers'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { todayTasks } from '@/lib/today'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-03T08:00:00Z')
const later = (h: number) => new Date(NOW.getTime() + h * 3600_000)
let db: Db
let staff: string
let bookingId: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const admin = await createFirstAdmin(db, { name: 'أحمد', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!admin.ok) throw new Error('admin')
  staff = admin.id
  const r = await createBooking(db, registration(), NOW)
  if (!r.ok) throw new Error('booking')
  bookingId = r.bookingId
  // 1,025 for one person; paid in full
  expect(await recordPayment(db, bookingId, 1025, 'cash', staff, NOW)).toEqual({ ok: true })
})

const status = async () => (await db.first<{ status: string }>('SELECT status FROM bookings WHERE id = ?', bookingId))!.status

describe('the seven figures of a booking', () => {
  test('before any change: original = final, net = paid, nothing left', async () => {
    expect(await bookingMoney(db, bookingId)).toEqual({ original: 1025, adjustments: 0, final: 1025, paid: 1025, refunded: 0, net: 1025, balance: 0 })
  })

  test('a refund alone gives money back without lowering the booking value, so it is owed again', async () => {
    const r = await recordRefund(db, bookingId, { amount: 200, method: 'cash', note: 'دُفع مرتين بالخطأ' }, staff, later(1))
    expect(r.ok).toBe(true)
    expect(await bookingMoney(db, bookingId)).toEqual({ original: 1025, adjustments: 0, final: 1025, paid: 1025, refunded: 200, net: 825, balance: 200 })
    expect(await status()).toBe('pending')
    expect(await db.first('SELECT hold_until FROM bookings WHERE id = ?', bookingId)).toEqual({ hold_until: null })
    // the 200 can be paid again, and not more
    expect(await recordPayment(db, bookingId, 201, 'cash', staff, later(2))).toEqual({ ok: false, error: 'invalid' })
    expect(await recordPayment(db, bookingId, 200, 'cash', staff, later(2))).toEqual({ ok: true })
    expect((await bookingMoney(db, bookingId))!.balance).toBe(0)
    expect(await status()).toBe('paid')
  })

  test('a refund with a settlement lowers the booking value by the same amount, with the reason', async () => {
    const r = await recordRefund(db, bookingId, { amount: 300, method: 'transfer', note: 'خصم', settle: { reason: 'اعتذر عن المدينة' } }, staff, later(1))
    if (!r.ok) throw new Error(r.error)
    expect(await bookingMoney(db, bookingId)).toEqual({ original: 1025, adjustments: -300, final: 725, paid: 1025, refunded: 300, net: 725, balance: 0 })
    expect(await status()).toBe('paid')
    expect(await db.first('SELECT amount, kind, reason, refund_id, staff_id FROM booking_adjustments')).toEqual({ amount: -300, kind: 'settlement', reason: 'اعتذر عن المدينة', refund_id: r.id, staff_id: staff })
  })

  test('a settlement needs a reason', async () => {
    expect(await recordRefund(db, bookingId, { amount: 300, method: 'cash', settle: { reason: '  ' } }, staff, later(1))).toEqual({ ok: false, error: 'invalid' })
    expect(await db.first('SELECT COUNT(*) AS n FROM refunds')).toEqual({ n: 0 })
  })

  test('a refund is never more than what was collected, net of earlier refunds', async () => {
    await recordRefund(db, bookingId, { amount: 1000, method: 'cash' }, staff, later(1))
    expect(await recordRefund(db, bookingId, { amount: 26, method: 'cash' }, staff, later(2))).toEqual({ ok: false, error: 'too_much' })
  })
})

describe('changing the booking value by hand', () => {
  test('is kept as an adjustment, so the original value stays visible', async () => {
    const other = await createBooking(db, registration({ lead: { ...registration().lead, passport_no: 'Q1234567', qid: '28581800999' } }), NOW)
    if (!other.ok) throw new Error('other')
    expect(await setBookingAmount(db, other.bookingId, 900, staff, 'خصم مجموعة')).toEqual({ ok: true })
    expect(await bookingMoney(db, other.bookingId)).toEqual({ original: 1025, adjustments: -125, final: 900, paid: 0, refunded: 0, net: 0, balance: 900 })
    expect(await db.first('SELECT amount, kind, reason FROM booking_adjustments WHERE booking_id = ?', other.bookingId)).toEqual({ amount: -125, kind: 'price', reason: 'خصم مجموعة' })
  })
  test('cannot go below what was collected', async () => {
    await recordRefund(db, bookingId, { amount: 100, method: 'cash' }, staff, later(1))
    expect(await setBookingAmount(db, bookingId, 900, staff, 'تسوية')).toEqual({ ok: false, error: 'invalid' })
    expect(await setBookingAmount(db, bookingId, 925, staff, 'تسوية بعد الاسترداد')).toEqual({ ok: true })
    expect(await bookingMoney(db, bookingId)).toMatchObject({ final: 925, net: 925, balance: 0 })
    expect(await status()).toBe('paid')
  })
})

describe('every screen uses the same balance', () => {
  test('statement, booking page and today list agree after a refund', async () => {
    await recordRefund(db, bookingId, { amount: 200, method: 'cash' }, staff, later(1))
    const s = (await statement(db, bookingId))!
    expect(s).toMatchObject({ original: 1025, adjustments: [], total: 1025, paid: 1025, refunded: 200, net: 825, remaining: 200 })
    expect((await getBookingDetail(db, bookingId))!.remaining).toBe(200)
    expect((await todayTasks(db, TRIP_ID, NOW)).unpaid.map((u) => u.remaining)).toEqual([200])
  })
  test('the statement lists adjustments with their reasons', async () => {
    await recordRefund(db, bookingId, { amount: 300, method: 'cash', settle: { reason: 'اعتذر عن المدينة' } }, staff, later(1))
    const s = (await statement(db, bookingId))!
    expect(s.adjustments).toEqual([expect.objectContaining({ amount: -300, kind: 'settlement', reason: 'اعتذر عن المدينة' })])
    expect(s).toMatchObject({ original: 1025, total: 725, net: 725, remaining: 0 })
  })
})
