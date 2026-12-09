import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking, recordPayment } from '@/lib/admin'
import { addCompanion } from '@/lib/companions'
import { createCampaign } from '@/lib/customers'
import { createDb, type Db } from '@/lib/db'
import {
  applyCouponToBooking, campaignBookings, checkCoupon, chooseDiscount, createCoupon, discountTotals, groupDiscount, groupReview,
  recomputeGroup, setGroupDiscount, updateCoupon,
} from '@/lib/discounts'
import { bookingMoney } from '@/lib/money'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-05T08:00:00Z')
const TODAY = '2026-12-05'
const PRICE = 1025 // seed trip, quad, with visa
let db: Db
let admin: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = a.id
})

let n = 0
const people = (count: number, phone = '+97455500147') => {
  const list = Array.from({ length: count }, () => person({ passport_no: passportNo(++n), phone }))
  return { lead: list[0], companions: list.slice(1).map((p) => ({ ...p, relation: 'أخ' })) }
}
const book = async (count: number, o: { phone?: string; coupon?: string } = {}) => {
  const r = await createBooking(db, registration({ ...people(count, o.phone), coupon: o.coupon }), NOW)
  if (!r.ok) throw new Error(`booking: ${JSON.stringify(r)}`)
  return r
}
const coupon = async (code: string, amount: number, extra: Record<string, string> = {}) => {
  const c = await createCoupon(db, { code, amount: String(amount), ...extra }, admin)
  if (!c.ok) throw new Error(`coupon ${c.error}`)
  return c.id
}

describe('rules', () => {
  test('group discount counts seat-takers from the trip minimum', () => {
    expect(groupDiscount({ group_min: 3, group_off: 50 }, 2)).toBe(0)
    expect(groupDiscount({ group_min: 3, group_off: 50 }, 4)).toBe(200)
    expect(groupDiscount({ group_min: null, group_off: null }, 9)).toBe(0)
  })
  test('the larger wins, ties go to the group, never above the total', () => {
    const c = { amount: 100, coupon: { code: 'X' } as never }
    expect(chooseDiscount(200, c, 3000)).toEqual({ kind: 'group', amount: 200 })
    expect(chooseDiscount(100, c, 3000)).toEqual({ kind: 'group', amount: 100 })
    expect(chooseDiscount(50, c, 3000)).toMatchObject({ kind: 'coupon', amount: 100 })
    expect(chooseDiscount(500, null, 300)).toEqual({ kind: 'group', amount: 300 })
    expect(chooseDiscount(0, null, null)).toBeNull()
  })
})

describe('at booking', () => {
  test('group discount lands as an adjustment: original stays, final drops', async () => {
    await setGroupDiscount(db, TRIP_ID, true, 3, 50, admin)
    const r = await book(4)
    expect(r).toMatchObject({ original: 4 * PRICE, amount: 4 * PRICE - 200, discount: { kind: 'group', amount: 200 } })
    expect(await bookingMoney(db, r.bookingId)).toMatchObject({ original: 4 * PRICE, adjustments: -200, final: 4 * PRICE - 200 })
    expect((await book(2, { phone: '+97433001111' })).discount).toBeNull()
  })

  test('a larger coupon beats the group discount; a smaller one is reported as beaten', async () => {
    await setGroupDiscount(db, TRIP_ID, true, 3, 50, admin)
    await coupon('BIG300', 300)
    await coupon('SMALL', 100)
    const big = await book(3, { coupon: 'big300' })
    expect(big).toMatchObject({ discount: { kind: 'coupon', amount: 300 }, coupon: 'applied', amount: 3 * PRICE - 300 })
    const small = await book(3, { phone: '+97433001111', coupon: 'SMALL' })
    expect(small).toMatchObject({ discount: { kind: 'group', amount: 150 }, coupon: 'group_better' })
    const bad = await book(1, { phone: '+97433002222', coupon: 'NOPE' })
    expect(bad).toMatchObject({ discount: null, coupon: 'refused', amount: PRICE })
  })

  test('once per phone number, frees up when the booking is cancelled, and the limit holds', async () => {
    await coupon('ONCE', 100, { maxUses: '1' })
    const first = await book(1, { coupon: 'ONCE' })
    expect(first.coupon).toBe('applied')
    expect((await checkCoupon(db, 'ONCE', { tripId: TRIP_ID, phone: '+97433009999', total: PRICE, today: TODAY })).ok).toBe(false) // used up
    await cancelBooking(db, first.bookingId, admin, 'تجربة')
    expect((await checkCoupon(db, 'ONCE', { tripId: TRIP_ID, phone: '+97433009999', total: PRICE, today: TODAY })).ok).toBe(true)

    await coupon('PERPHONE', 50)
    expect((await book(1, { phone: '+97433005555', coupon: 'PERPHONE' })).coupon).toBe('applied')
    expect((await book(1, { phone: '3300 5555', coupon: 'PERPHONE' })).coupon).toBe('refused')
  })

  test('expired, stopped, other trip and visa-only bookings get nothing', async () => {
    await coupon('OLD', 100, { validUntil: '2026-12-01' })
    await coupon('OTHER', 100, { tripId: TRIP_ID })
    const id = await coupon('STOP', 100)
    await updateCoupon(db, id, { code: 'STOP', amount: '100', active: false }, admin)
    const check = (code: string, tripId = TRIP_ID, total: number | null = PRICE) => checkCoupon(db, code, { tripId, phone: '+97433000000', total, today: TODAY })
    expect(await check('OLD')).toMatchObject({ ok: false, reason: 'expired' })
    expect(await check('STOP')).toMatchObject({ ok: false, reason: 'inactive' })
    expect(await check('OTHER', 'another-trip')).toMatchObject({ ok: false, reason: 'trip' })
    expect(await check('OTHER', TRIP_ID, null)).toMatchObject({ ok: false, reason: 'no_price' })
  })
})

describe('on an existing booking', () => {
  test('staff apply a coupon; refused once fully paid', async () => {
    await coupon('PHONE150', 150)
    const r = await book(1)
    expect(await applyCouponToBooking(db, r.bookingId, 'phone150', admin, NOW)).toMatchObject({ ok: true, amount: 150 })
    expect((await bookingMoney(db, r.bookingId))!.final).toBe(PRICE - 150)
    expect((await applyCouponToBooking(db, r.bookingId, 'PHONE150', admin, NOW)).ok).toBe(false)

    await coupon('LATE', 50)
    const paid = await book(1, { phone: '+97433007777' })
    await recordPayment(db, paid.bookingId, PRICE, 'cash', admin, NOW)
    expect(await applyCouponToBooking(db, paid.bookingId, 'LATE', admin, NOW)).toEqual({ ok: false, error: 'paid' })
  })

  test('adding a companion flags the group discount; «أعد الحساب» fixes it', async () => {
    await setGroupDiscount(db, TRIP_ID, true, 3, 50, admin)
    const r = await book(3)
    expect(await groupReview(db, r.bookingId)).toBeNull()
    const added = await addCompanion(db, r.bookingId, { ...person({ passport_no: passportNo(++n) }), relation: 'أخ' }, admin, NOW)
    expect(added.ok).toBe(true)
    expect(await groupReview(db, r.bookingId)).toEqual({ now: 150, should: 200 })
    expect((await bookingMoney(db, r.bookingId))!.final).toBe(4 * PRICE - 150) // unchanged until the admin decides
    expect(await recomputeGroup(db, r.bookingId, admin)).toBe(true)
    expect(await bookingMoney(db, r.bookingId)).toMatchObject({ original: 4 * PRICE, final: 4 * PRICE - 200 })
    expect(await groupReview(db, r.bookingId)).toBeNull()
  })
})

describe('reports', () => {
  test('totals per trip and the bookings a campaign coupon brought', async () => {
    await setGroupDiscount(db, TRIP_ID, true, 3, 50, admin)
    const k = await createCampaign(db, { name: 'رجب', segment: 'all', message: 'x' }, admin)
    if (!k.ok) throw new Error('campaign')
    await coupon('RAJAB', 400, { campaignId: k.id })
    await book(3)
    await book(1, { phone: '+97433001111', coupon: 'RAJAB' })
    expect(await discountTotals(db)).toEqual([
      { trip_id: TRIP_ID, kind: 'coupon', code: 'RAJAB', bookings: 1, total: 400 },
      { trip_id: TRIP_ID, kind: 'group', code: null, bookings: 1, total: 150 },
    ])
    expect(await campaignBookings(db)).toEqual([{ campaign_id: k.id, bookings: 1 }])
  })

  test('a used coupon keeps its code and amount', async () => {
    const id = await coupon('KEEP', 100)
    await book(1, { coupon: 'KEEP' })
    await updateCoupon(db, id, { code: 'CHANGED', amount: '999', maxUses: '5', active: true }, admin)
    expect(await db.first('SELECT code, amount, max_uses FROM coupons WHERE id = ?', id)).toEqual({ code: 'KEEP', amount: 100, max_uses: 5 })
    expect(await createCoupon(db, { code: 'keep', amount: '10' }, admin)).toEqual({ ok: false, error: 'code_taken' })
  })
})
