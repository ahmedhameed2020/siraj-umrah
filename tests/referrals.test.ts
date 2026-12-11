import { beforeEach, describe, expect, test } from 'vitest'
import { cancelBooking } from '@/lib/admin'
import { createDb, type Db } from '@/lib/db'
import { checkCoupon, discountTotals, listCoupons } from '@/lib/discounts'
import { bookingMoney } from '@/lib/money'
import {
  applyCreditToBooking, availableCredit, codeForLink, ensureReferralCode, inviterSummary, makeCode, recordOpen, referralOverview, referralSettings,
  pendingCredit, referrerFor, setReferralSettings, settleRewards,
} from '@/lib/referrals'
import { createBooking } from '@/lib/registration'
import { createFirstAdmin } from '@/lib/staff'
import { migratedD1 } from './helpers/d1'
import { TRIP_ID, passportNo, person, registration } from './helpers/fixtures'

const NOW = new Date('2026-12-05T08:00:00Z')
const PRICE = 1025 // seed trip, quad, with visa
const INVITER = '+97455500147'
const RELATIVE = '+97433112233'
let db: Db
let admin: string

beforeEach(async () => {
  db = createDb(await migratedD1())
  const a = await createFirstAdmin(db, { name: 'المدير', email: 'owner@example.com', password: 'a-long-passphrase' })
  if (!a.ok) throw new Error('admin')
  admin = a.id
})

let n = 0
const book = async (phone: string, o: { coupon?: string; count?: number; name_en?: string; proven?: boolean } = {}) => {
  const list = Array.from({ length: o.count ?? 1 }, () => person({ passport_no: passportNo(++n), phone, ...(o.name_en ? { name_en: o.name_en } : {}) }))
  const r = await createBooking(db, registration({ lead: list[0], companions: list.slice(1).map((p) => ({ ...p, relation: 'أخ' })), coupon: o.coupon }), NOW,
    o.proven ? { creditKey: phone.replace(/\D/g, '').slice(-8) } : {})
  if (!r.ok) throw new Error(`booking: ${JSON.stringify(r)}`)
  return r
}
const paid = (id: string) => db.run(`UPDATE bookings SET status = 'paid' WHERE id = ?`, id)
/** The seed trip leaves on 18 Dec; moving it into the past makes its paid bookings «travelled». */
const tripLeft = () => db.run(`UPDATE trips SET depart_date = '2026-12-01' WHERE id = ?`, TRIP_ID)

/** An inviter who has travelled, with their code. */
const inviter = async () => {
  const first = await book(INVITER, { name_en: 'Ahmad Ali Hassan' })
  await paid(first.bookingId)
  await tripLeft()
  const who = await referrerFor(db, first.bookingId, NOW)
  if (!who) throw new Error('not a referrer')
  return { booking: first, code: await ensureReferralCode(db, who) }
}

describe('codes', () => {
  test('first Latin name and two unambiguous characters', () => {
    expect(makeCode('Ahmad Ali', () => 0)).toBe('AHMAD-AA')
    expect(makeCode('Abdulrahman', () => 0.99)).toMatch(/^ABDULR-[A-Z2-9]{2}$/)
    expect(makeCode('', () => 0)).toBe('SIRAJ-AA')
    expect(makeCode('x', () => 0)).toBe('SIRAJ-AA')
  })

  test('only someone who has travelled gets a code, and always the same one', async () => {
    const first = await book(INVITER, { name_en: 'Ahmad Ali Hassan' })
    expect(await referrerFor(db, first.bookingId, NOW)).toBeNull() // not paid, trip ahead
    await paid(first.bookingId)
    expect(await referrerFor(db, first.bookingId, NOW)).toBeNull() // trip ahead
    await tripLeft()
    const who = await referrerFor(db, first.bookingId, NOW)
    expect(who).toMatchObject({ key: '55500147' })
    const a = await ensureReferralCode(db, who!)
    const b = await ensureReferralCode(db, who!)
    expect(a.id).toBe(b.id)
    expect(a.code).toMatch(/^AHMAD-/)
    expect(a.amount).toBe(50)
    expect(await codeForLink(db, a.code.toLowerCase())).toMatchObject({ id: a.id })
  })

  test('referral codes stay out of the coupons list', async () => {
    await inviter()
    expect(await listCoupons(db)).toHaveLength(0)
  })
})

describe('the relative', () => {
  test('a new phone gets the discount as a coupon adjustment', async () => {
    const { code } = await inviter()
    const r = await book(RELATIVE, { coupon: code.code })
    expect(r).toMatchObject({ coupon: 'applied', discount: { kind: 'coupon', amount: 50 }, amount: PRICE - 50 })
    expect(await bookingMoney(db, r.bookingId)).toMatchObject({ original: PRICE, final: PRICE - 50 })
    const totals = await discountTotals(db)
    expect(totals.find((t) => t.code === 'ادعُ أهلك')).toMatchObject({ bookings: 1, total: 50 })
  })

  test('refused for the inviter, and for a phone that has booked before', async () => {
    const { code } = await inviter()
    const today = '2026-12-05'
    expect(await checkCoupon(db, code.code, { tripId: TRIP_ID, phone: INVITER, total: PRICE, today })).toMatchObject({ ok: false, reason: 'not_new' })
    await book('+97466778899')
    expect(await checkCoupon(db, code.code, { tripId: TRIP_ID, phone: '0097466778899', total: PRICE, today })).toMatchObject({ ok: false, reason: 'not_new' })
    expect(await checkCoupon(db, code.code, { tripId: TRIP_ID, phone: RELATIVE, total: PRICE, today })).toMatchObject({ ok: true, amount: 50 })
    expect(await checkCoupon(db, code.code, { tripId: TRIP_ID, phone: null, total: PRICE, today })).toMatchObject({ ok: false })
  })

  test('a phone whose only booking expired counts as new', async () => {
    const { code } = await inviter()
    const old = await book(RELATIVE)
    await db.run(`UPDATE bookings SET status = 'expired' WHERE id = ?`, old.bookingId)
    expect((await book(RELATIVE, { coupon: code.code })).coupon).toBe('applied')
  })
})

describe('the inviter', () => {
  test('earns credit once the relative is paid and the trip has left, and spends it on the next booking', async () => {
    const { code } = await inviter()
    const rel = await book(RELATIVE, { coupon: code.code })
    expect(await settleRewards(db, NOW)).toBe(0) // not paid yet
    await paid(rel.bookingId)
    expect(await settleRewards(db, NOW)).toBe(1)
    expect(await settleRewards(db, NOW)).toBe(0) // once per referred booking
    expect(await availableCredit(db, '55500147')).toBe(50)

    const next = await book(INVITER, { proven: true })
    expect(next).toMatchObject({ credit: 50, amount: PRICE - 50 })
    expect(await bookingMoney(db, next.bookingId)).toMatchObject({ original: PRICE, final: PRICE - 50 })
    expect(await availableCredit(db, '55500147')).toBe(0)
    expect((await book(INVITER, { proven: true })).credit).toBe(0) // spent

    await cancelBooking(db, next.bookingId, admin, 'تجربة')
    expect(await availableCredit(db, '55500147')).toBe(50) // a cancelled booking gives it back
  })

  test('someone who only types the inviter\'s phone does not spend the credit; the owner applies it after checking', async () => {
    const { code } = await inviter()
    await paid((await book(RELATIVE, { coupon: code.code })).bookingId)
    const typed = await book(INVITER)
    expect(typed).toMatchObject({ credit: 0, amount: PRICE })
    expect(await availableCredit(db, '55500147')).toBe(50)
    const notice = await db.first<{ text: string }>(`SELECT text FROM notifications WHERE booking_id = ? AND kind = 'booking.created'`, typed.bookingId)
    expect(notice!.text).toContain('«ادعُ أهلك»')
    expect(notice!.text).not.toContain('50')

    expect(await pendingCredit(db, typed.bookingId, NOW)).toEqual({ amount: 50 })
    expect(await applyCreditToBooking(db, typed.bookingId, admin, NOW)).toEqual({ ok: true, amount: 50 })
    expect(await bookingMoney(db, typed.bookingId)).toMatchObject({ original: PRICE, final: PRICE - 50 })
    expect(await availableCredit(db, '55500147')).toBe(0)
    expect(await pendingCredit(db, typed.bookingId, NOW)).toBeNull()
    expect(await applyCreditToBooking(db, typed.bookingId, admin, NOW)).toEqual({ ok: false, error: 'none' })
  })

  test('a cancelled relative earns nothing', async () => {
    const { code } = await inviter()
    const rel = await book(RELATIVE, { coupon: code.code })
    await cancelBooking(db, rel.bookingId, admin, 'تجربة')
    expect(await settleRewards(db, NOW)).toBe(0)
  })

  test('rewards stop at the yearly cap', async () => {
    const { code } = await inviter()
    await setReferralSettings(db, { off: 50, reward: 50, cap: 2 }, admin)
    for (const phone of ['+97433000001', '+97433000002', '+97433000003']) await paid((await book(phone, { coupon: code.code })).bookingId)
    expect(await settleRewards(db, NOW)).toBe(2)
    expect(await availableCredit(db, '55500147')).toBe(100)
  })

  test('summary for the portal card', async () => {
    const { code } = await inviter()
    await paid((await book(RELATIVE, { coupon: code.code })).bookingId)
    await book('+97433000009', { coupon: code.code })
    expect(await inviterSummary(db, code, NOW)).toMatchObject({ invited: 2, travelled: 1, credit: 50, opens: 0 })
  })
})

describe('settings', () => {
  test('defaults, then the admin changes them and unused codes follow', async () => {
    expect(await referralSettings(db)).toEqual({ off: 50, reward: 50, cap: 5 })
    const { code } = await inviter()
    expect(await setReferralSettings(db, { off: 0, reward: 50, cap: 5 }, admin)).toBe(false)
    expect(await setReferralSettings(db, { off: 75, reward: 60, cap: 3 }, admin)).toBe(true)
    expect(await referralSettings(db)).toEqual({ off: 75, reward: 60, cap: 3 })
    expect((await codeForLink(db, code.code))?.amount).toBe(75)
  })
})

describe('opens', () => {
  test('link-preview fetchers do not count, a person counts once a day', async () => {
    const { code } = await inviter()
    const human = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'
    expect(await recordOpen(db, code.id, { ip: '1.2.3.4', userAgent: 'WhatsApp/2.23.20.0 A', now: NOW })).toBe(false)
    expect(await recordOpen(db, code.id, { ip: '1.2.3.4', userAgent: 'facebookexternalhit/1.1', now: NOW })).toBe(false)
    expect(await recordOpen(db, code.id, { ip: '1.2.3.4', userAgent: human, now: NOW })).toBe(true)
    expect(await recordOpen(db, code.id, { ip: '1.2.3.4', userAgent: human, now: NOW })).toBe(false)
    expect(await recordOpen(db, code.id, { ip: '5.6.7.8', userAgent: human, now: NOW })).toBe(true)
    const o = await referralOverview(db, NOW)
    expect(o).toMatchObject({ codes: 1, opens: 2, booked: 0 })
  })
})
