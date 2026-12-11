import type { Db, SqlStatement } from './db'
import { phoneKey } from './portal'
import { qatarDate } from './trips'
import { referralAllowed } from './referrals'

/*
 * Discounts (CRM phase 2). Two kinds, never added together: a group discount the admin sets per trip
 * (from N seat-taking people, X riyals off each) and coupons the admin creates (a fixed amount on the
 * whole booking). A booking gets the larger of the two. Each lands as an adjustment on the booking's value,
 * so the original price stays on record and every paper shows original − discount = final.
 * A coupon counts once per phone number and is free again when its booking is cancelled or expires.
 */

export const LIVE = `('pending', 'review', 'paid')`

export interface Coupon {
  id: string; code: string; amount: number; trip_id: string | null; valid_until: string | null; max_uses: number | null
  campaign_id: string | null; active: number; note: string | null; created_at: string
  kind: 'coupon' | 'referral'; referrer_key: string | null; referrer_name: string | null
}

export const normaliseCode = (code: string | null | undefined) => (code ?? '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9\-_]/g, '').slice(0, 24)

/** Group discount for a booking: zero unless the trip has one and enough people take a seat. */
export function groupDiscount(trip: { group_min?: number | null; group_off?: number | null }, seats: number): number {
  if (!trip.group_min || !trip.group_off || seats < trip.group_min) return 0
  return seats * trip.group_off
}

export type CouponCheck =
  | { ok: true; coupon: Coupon; amount: number }
  | { ok: false; reason: 'unknown' | 'inactive' | 'expired' | 'trip' | 'used_up' | 'phone_used' | 'no_price' | 'not_new' }

/** Live uses of a coupon (bookings still holding or paid), and whether this phone already used it. */
const USES = `(SELECT COUNT(*) FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id WHERE a.coupon_id = c.id AND b.status IN ${LIVE})`
const PHONE_USED = `EXISTS (SELECT 1 FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id WHERE a.coupon_id = c.id AND a.phone_key = ? AND b.status IN ${LIVE})`

/**
 * Whether a code can go on a booking for this trip and phone. The caller shows one message for every
 * refusal, so trying codes reveals nothing about which exist.
 */
export async function checkCoupon(db: Db, code: string, o: { tripId: string; phone: string | null | undefined; total: number | null; today: string; skipPhone?: boolean }): Promise<CouponCheck> {
  const clean = normaliseCode(code)
  if (!clean) return { ok: false, reason: 'unknown' }
  const c = await db.first<Coupon & { uses: number; phone_used: number }>(
    `SELECT c.*, ${USES} AS uses, ${PHONE_USED} AS phone_used FROM coupons c WHERE c.code = ? COLLATE NOCASE`, phoneKey(o.phone) || '-', clean)
  if (!c) return { ok: false, reason: 'unknown' }
  if (!c.active) return { ok: false, reason: 'inactive' }
  if (c.valid_until && o.today > c.valid_until) return { ok: false, reason: 'expired' }
  if (c.trip_id && c.trip_id !== o.tripId) return { ok: false, reason: 'trip' }
  if (o.total == null) return { ok: false, reason: 'no_price' }
  if (c.max_uses != null && c.uses >= c.max_uses) return { ok: false, reason: 'used_up' }
  // The phone rules are left out of the form's preview (skipPhone): answering them there would tell anyone whether a
  // number is a customer. The booking itself always checks them.
  if (!o.skipPhone && c.phone_used) return { ok: false, reason: 'phone_used' }
  // A referral code is for someone new to us, and never for the inviter.
  if (!o.skipPhone && c.kind === 'referral' && !(await referralAllowed(db, c.referrer_key ?? '', o.phone))) return { ok: false, reason: 'not_new' }
  return { ok: true, coupon: c, amount: Math.min(c.amount, o.total) }
}

export type Chosen = { kind: 'group'; amount: number } | { kind: 'coupon'; amount: number; coupon: Coupon } | null

/** The larger of the two, never more than the booking is worth. Ties go to the group discount (needs no code). */
export function chooseDiscount(group: number, coupon: { amount: number; coupon: Coupon } | null, total: number | null): Chosen {
  if (total == null || total <= 0) return null
  const g = Math.min(group, total)
  const c = coupon ? Math.min(coupon.amount, total) : 0
  if (c > g && coupon) return { kind: 'coupon', amount: c, coupon: coupon.coupon }
  return g > 0 ? { kind: 'group', amount: g } : null
}

export const groupReason = (seats: number, off: number) => `خصم مجموعة: ${seats} × ${off}`
export const couponReason = (code: string, referral = false) => referral ? `دعوة ${code}` : `كوبون ${code}`

/**
 * Statements that put the chosen discount on a booking being created or edited, run in the caller's batch
 * after the booking row exists. The coupon row is written only while the coupon still has room and this phone
 * has not used it (two bookings racing for the last use cannot both win); the group row only when no coupon
 * row landed. A last statement sets the booking's final value from its original plus every adjustment.
 */
export function discountStatements(o: {
  bookingId: string; original: number; chosen: Chosen; group: number; seats: number; groupOff: number | null | undefined
  phone: string | null | undefined; staffId: string | null; today: string
}): SqlStatement[] {
  const out: SqlStatement[] = []
  const exists = `EXISTS (SELECT 1 FROM bookings WHERE id = ?)`
  if (o.chosen?.kind === 'coupon') {
    const c = o.chosen.coupon
    out.push({
      sql: `INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, staff_id, coupon_id, phone_key)
            SELECT ?, ?, ?, 'coupon', ?, ?, c.id, ? FROM coupons c
            WHERE c.id = ? AND c.active = 1 AND (c.valid_until IS NULL OR c.valid_until >= ?)
              AND (c.max_uses IS NULL OR ${USES} < c.max_uses) AND NOT ${PHONE_USED} AND ${exists}`,
      params: [crypto.randomUUID(), o.bookingId, -o.chosen.amount, couponReason(c.code, c.kind === 'referral'), o.staffId, phoneKey(o.phone) || null,
        c.id, o.today, phoneKey(o.phone) || '-', o.bookingId],
    })
  }
  const group = Math.min(o.group, o.original)
  if (group > 0) {
    out.push({
      sql: `INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, staff_id)
            SELECT ?, ?, ?, 'group', ?, ? WHERE ${exists}
              AND NOT EXISTS (SELECT 1 FROM booking_adjustments WHERE booking_id = ? AND kind IN ('group', 'coupon'))`,
      params: [crypto.randomUUID(), o.bookingId, -group, groupReason(o.seats, o.groupOff ?? 0), o.staffId, o.bookingId, o.bookingId],
    })
  }
  if (out.length) out.push(finalValue(o.bookingId, o.original))
  return out
}

/** bookings.amount = original + adjustments. */
export const finalValue = (bookingId: string, original: number): SqlStatement => ({
  sql: `UPDATE bookings SET amount = ? + (SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = ?) WHERE id = ?`,
  params: [original, bookingId, bookingId],
})

// ---------- On an existing booking (staff) ----------

interface BookingForDiscount {
  id: string; trip_id: string; status: string; amount: number | null; seats: number; adj: number; paid: number; refunded: number
  group_min: number | null; group_off: number | null; phone: string | null; has_discount: number
}

async function bookingForDiscount(db: Db, bookingId: string) {
  return db.first<BookingForDiscount>(
    `SELECT b.id, b.trip_id, b.status, b.amount, b.seats, t.group_min, t.group_off,
            (SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = b.id) AS adj,
            (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid,
            (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS refunded,
            (SELECT phone FROM pilgrims WHERE booking_id = b.id AND phone IS NOT NULL AND phone != '' ORDER BY is_lead DESC LIMIT 1) AS phone,
            EXISTS (SELECT 1 FROM booking_adjustments WHERE booking_id = b.id AND kind IN ('group', 'coupon')) AS has_discount
       FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`, bookingId)
}

export type ApplyResult = { ok: true; amount: number; replaced: boolean } | { ok: false; error: 'not_found' | 'closed' | 'paid' | 'invalid' | 'smaller' }

/**
 * A staff member types a coupon code on a booking (one made by phone, say). Only for a live booking with a set
 * price that is not fully paid. A coupon replaces a smaller group discount; a larger group discount stays.
 */
export async function applyCouponToBooking(db: Db, bookingId: string, code: string, staffId: string, now: Date): Promise<ApplyResult> {
  const b = await bookingForDiscount(db, bookingId)
  if (!b) return { ok: false, error: 'not_found' }
  if (!['pending', 'review', 'paid'].includes(b.status)) return { ok: false, error: 'closed' }
  if (b.amount == null) return { ok: false, error: 'invalid' }
  const original = b.amount - b.adj
  if (b.paid - b.refunded >= b.amount) return { ok: false, error: 'paid' }
  const today = qatarDate(now)
  const check = await checkCoupon(db, code, { tripId: b.trip_id, phone: b.phone, total: original, today })
  if (!check.ok) return { ok: false, error: 'invalid' }
  const current = await db.first<{ kind: string; amount: number }>(`SELECT kind, amount FROM booking_adjustments WHERE booking_id = ? AND kind IN ('group', 'coupon')`, bookingId)
  if (current?.kind === 'coupon') return { ok: false, error: 'invalid' }
  if (current && -current.amount >= check.amount) return { ok: false, error: 'smaller' }
  const writes: SqlStatement[] = []
  if (current) writes.push({ sql: `DELETE FROM booking_adjustments WHERE booking_id = ? AND kind = 'group'`, params: [bookingId] })
  writes.push(...discountStatements({ bookingId, original, chosen: { kind: 'coupon', amount: check.amount, coupon: check.coupon }, group: 0, seats: b.seats, groupOff: b.group_off, phone: b.phone, staffId, today }))
  writes.push(audit(staffId, 'booking.coupon', bookingId, { code: check.coupon.code, replaced_group: !!current }))
  await db.batch(writes)
  const landed = await db.first(`SELECT 1 AS one FROM booking_adjustments WHERE booking_id = ? AND kind = 'coupon'`, bookingId)
  if (!landed) {
    // Lost a race for the last use: put the group discount back if there was one.
    if (current) await db.batch(discountStatements({ bookingId, original, chosen: null, group: -current.amount, seats: b.seats, groupOff: b.group_off, phone: b.phone, staffId, today }))
    return { ok: false, error: 'invalid' }
  }
  return { ok: true, amount: check.amount, replaced: !!current }
}

/**
 * When people are added to or taken off a booking, its group discount may no longer match. Never changed by
 * itself: the booking page shows this and the admin presses «أعد الحساب».
 */
export async function groupReview(db: Db, bookingId: string): Promise<{ now: number; should: number } | null> {
  const b = await bookingForDiscount(db, bookingId)
  if (!b || b.amount == null || !['pending', 'review', 'paid'].includes(b.status)) return null
  const current = await db.first<{ kind: string; amount: number }>(`SELECT kind, amount FROM booking_adjustments WHERE booking_id = ? AND kind IN ('group', 'coupon')`, bookingId)
  if (current?.kind === 'coupon') return null
  const now = current ? -current.amount : 0
  const should = Math.min(groupDiscount(b, b.seats), b.amount - b.adj)
  return now === should ? null : { now, should }
}

export async function recomputeGroup(db: Db, bookingId: string, staffId: string): Promise<boolean> {
  const b = await bookingForDiscount(db, bookingId)
  const review = await groupReview(db, bookingId)
  if (!b || !review || b.amount == null) return false
  const original = b.amount - b.adj
  await db.batch([
    { sql: `DELETE FROM booking_adjustments WHERE booking_id = ? AND kind = 'group'`, params: [bookingId] },
    ...(review.should > 0
      ? discountStatements({ bookingId, original, chosen: { kind: 'group', amount: review.should }, group: review.should, seats: b.seats, groupOff: b.group_off, phone: b.phone, staffId, today: '' })
      : [finalValue(bookingId, original)]),
    audit(staffId, 'booking.group_recomputed', bookingId, { from: review.now, to: review.should }),
  ])
  return true
}

const audit = (staffId: string, action: string, bookingId: string, detail: object): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, ?, 'booking', ?, ?)`,
  params: [crypto.randomUUID(), staffId, action, bookingId, JSON.stringify(detail)],
})

// ---------- Coupons (admin) ----------

export type CouponInput = { code: string; amount: string; tripId?: string; validUntil?: string; maxUses?: string; campaignId?: string; note?: string }
export type CouponError = 'code' | 'code_taken' | 'amount' | 'date' | 'uses'

function parseCoupon(input: CouponInput): { ok: true; v: { code: string; amount: number; tripId: string | null; validUntil: string | null; maxUses: number | null; campaignId: string | null; note: string | null } } | { ok: false; error: CouponError } {
  const code = normaliseCode(input.code)
  if (code.length < 3) return { ok: false, error: 'code' }
  const amount = Number(input.amount)
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000) return { ok: false, error: 'amount' }
  const validUntil = (input.validUntil ?? '').trim() || null
  if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return { ok: false, error: 'date' }
  const uses = (input.maxUses ?? '').trim()
  const maxUses = uses ? Number(uses) : null
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100000)) return { ok: false, error: 'uses' }
  return { ok: true, v: { code, amount, tripId: input.tripId || null, validUntil, maxUses, campaignId: input.campaignId || null, note: (input.note ?? '').trim().slice(0, 200) || null } }
}

export async function createCoupon(db: Db, input: CouponInput, staffId: string): Promise<{ ok: true; id: string } | { ok: false; error: CouponError }> {
  const p = parseCoupon(input)
  if (!p.ok) return p
  if (await db.first('SELECT 1 AS one FROM coupons WHERE code = ? COLLATE NOCASE', p.v.code)) return { ok: false, error: 'code_taken' }
  const id = crypto.randomUUID()
  await db.batch([
    { sql: `INSERT INTO coupons (id, code, amount, trip_id, valid_until, max_uses, campaign_id, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, p.v.code, p.v.amount, p.v.tripId, p.v.validUntil, p.v.maxUses, p.v.campaignId, p.v.note, staffId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'coupon.created', 'coupon', ?, ?)`,
      params: [crypto.randomUUID(), staffId, id, JSON.stringify({ code: p.v.code, amount: p.v.amount })] },
  ])
  return { ok: true, id }
}

/** Edits limits and wording. The code and amount of a coupon already used stay as they were, so papers stay true. */
export async function updateCoupon(db: Db, id: string, input: CouponInput & { active: boolean }, staffId: string): Promise<{ ok: true } | { ok: false; error: CouponError | 'not_found' }> {
  const before = await db.first<Coupon & { used: number }>(`SELECT c.*, (SELECT COUNT(*) FROM booking_adjustments WHERE coupon_id = c.id) AS used FROM coupons c WHERE c.id = ?`, id)
  if (!before) return { ok: false, error: 'not_found' }
  const p = parseCoupon(before.used ? { ...input, code: before.code, amount: String(before.amount) } : input)
  if (!p.ok) return p
  if (p.v.code !== before.code && (await db.first('SELECT 1 AS one FROM coupons WHERE code = ? COLLATE NOCASE AND id != ?', p.v.code, id))) return { ok: false, error: 'code_taken' }
  await db.batch([
    { sql: `UPDATE coupons SET code = ?, amount = ?, trip_id = ?, valid_until = ?, max_uses = ?, campaign_id = ?, note = ?, active = ? WHERE id = ?`,
      params: [p.v.code, p.v.amount, p.v.tripId, p.v.validUntil, p.v.maxUses, p.v.campaignId, p.v.note, input.active ? 1 : 0, id] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'coupon.updated', 'coupon', ?, ?)`,
      params: [crypto.randomUUID(), staffId, id, JSON.stringify({ active: input.active })] },
  ])
  return { ok: true }
}

export function listCoupons(db: Db) {
  return db.all<Coupon & { uses: number; trip_name: string | null; campaign_name: string | null; total_off: number }>(
    `SELECT c.*, ${USES} AS uses, t.name AS trip_name, k.name AS campaign_name,
            (SELECT COALESCE(-SUM(a.amount), 0) FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id WHERE a.coupon_id = c.id AND b.status IN ${LIVE}) AS total_off
       FROM coupons c LEFT JOIN trips t ON t.id = c.trip_id LEFT JOIN campaigns k ON k.id = c.campaign_id
     WHERE c.kind = 'coupon'
      ORDER BY c.active DESC, c.created_at DESC`)
}

export async function getCoupon(db: Db, id: string) {
  const c = await db.first<Coupon & { uses: number }>(`SELECT c.*, ${USES} AS uses FROM coupons c WHERE c.id = ?`, id)
  if (!c) return null
  const bookings = await db.all<{ booking_id: string; number: string; status: string; name: string; trip: string; created_at: string }>(
    `SELECT b.id AS booking_id, b.number, b.status, (SELECT name_ar FROM pilgrims WHERE booking_id = b.id AND is_lead = 1) AS name, t.name AS trip, a.created_at
       FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id JOIN trips t ON t.id = b.trip_id
      WHERE a.coupon_id = ? ORDER BY a.created_at DESC`, id)
  return { ...c, bookings }
}

/** Per trip: how much went in group discounts and in each coupon, on bookings still live. For the numbers page. */
export function discountTotals(db: Db) {
  return db.all<{ trip_id: string; kind: 'group' | 'coupon'; code: string | null; bookings: number; total: number }>(
    `SELECT b.trip_id, a.kind, CASE WHEN c.kind = 'referral' THEN 'ادعُ أهلك' ELSE c.code END AS code, COUNT(DISTINCT a.booking_id) AS bookings, -SUM(a.amount) AS total
       FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id LEFT JOIN coupons c ON c.id = a.coupon_id
      WHERE a.kind IN ('group', 'coupon') AND b.status IN ${LIVE}
      GROUP BY b.trip_id, a.kind, 3 ORDER BY b.trip_id, a.kind, 3`)
}

/** Bookings that came with a campaign's coupon: which trip ad brought bookings. */
export function campaignBookings(db: Db) {
  return db.all<{ campaign_id: string; bookings: number }>(
    `SELECT c.campaign_id, COUNT(DISTINCT a.booking_id) AS bookings FROM coupons c
       JOIN booking_adjustments a ON a.coupon_id = c.id JOIN bookings b ON b.id = a.booking_id
      WHERE c.campaign_id IS NOT NULL AND b.status IN ${LIVE} GROUP BY c.campaign_id`)
}

/** Sets or clears a trip's group discount. */
export async function setGroupDiscount(db: Db, tripId: string, on: boolean, min: number, off: number, staffId: string): Promise<boolean> {
  if (on && (!Number.isInteger(min) || min < 2 || min > 60 || !Number.isInteger(off) || off < 1 || off > 10000)) return false
  const r = await db.run(`UPDATE trips SET group_min = ?, group_off = ? WHERE id = ?`, on ? min : null, on ? off : null, tripId)
  if (!r.changes) return false
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'trip.group_discount', 'trip', ?, ?)`,
    crypto.randomUUID(), staffId, tripId, JSON.stringify(on ? { min, off } : { off: true }))
  return true
}
