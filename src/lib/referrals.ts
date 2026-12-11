import type { Db, SqlStatement } from './db'
import { phoneKey } from './portal'
import { qatarDate } from './trips'

/*
 * «ادعُ أهلك» (ADR-005). A pilgrim who has travelled with us gets one personal code. A relative who books with it
 * for the first time gets a discount (an ordinary coupon adjustment); once the relative's booking is paid and the
 * trip has left, the inviter earns a credit (a row in referral_rewards), taken off their next booking as an
 * adjustment of kind 'referral'. Credit is never stored as a balance: available = earned − spent on live bookings,
 * so a cancelled or expired booking gives it back by itself.
 */

/** Bookings still holding or paid (the same set discounts count). */
const LIVE = `('pending', 'review', 'paid')`

export interface ReferralSettings { off: number; reward: number; cap: number }
export const REFERRAL_DEFAULTS: ReferralSettings = { off: 50, reward: 50, cap: 5 }
const KEYS = { off: 'referral_off', reward: 'referral_reward', cap: 'referral_cap' } as const

/** Pilgrims' phones are stored clean (+digits), so the last eight characters are the phone key. */
const KEY_OF = (col: string) => `substr(${col}, -8)`

export async function referralSettings(db: Db): Promise<ReferralSettings> {
  const rows = await db.all<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key IN ('referral_off', 'referral_reward', 'referral_cap')`)
  const got = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]))
  const pick = (k: keyof ReferralSettings, min: number, max: number) => {
    const v = got[KEYS[k]]
    return Number.isInteger(v) && v >= min && v <= max ? v : REFERRAL_DEFAULTS[k]
  }
  return { off: pick('off', 1, 10000), reward: pick('reward', 1, 10000), cap: pick('cap', 1, 100) }
}

/** Admin changes the amounts. Codes not yet used take the new discount; papers already issued keep theirs. */
export async function setReferralSettings(db: Db, s: ReferralSettings, staffId: string): Promise<boolean> {
  const ok = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max
  if (!ok(s.off, 1, 10000) || !ok(s.reward, 1, 10000) || !ok(s.cap, 1, 100)) return false
  const put = (key: string, value: number): SqlStatement => ({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, params: [key, String(value)],
  })
  await db.batch([
    put(KEYS.off, s.off), put(KEYS.reward, s.reward), put(KEYS.cap, s.cap),
    { sql: `UPDATE coupons SET amount = ? WHERE kind = 'referral'`, params: [s.off] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'referral.settings', 'settings', 'referral', ?)`,
      params: [crypto.randomUUID(), staffId, JSON.stringify(s)] },
  ])
  return true
}

// ---------- Who may invite, and their code ----------

/** Paid and the trip has left: the booking's lead has travelled with us. */
const TRAVELLED = (b: string, t: string, today: string) => `${b}.status = 'paid' AND ${t}.depart_date < '${today}'`

export interface Referrer { key: string; nameAr: string; nameEn: string }

/**
 * The lead of this booking, if they have travelled with us (on this booking or an earlier one) and have a phone.
 * An earlier booking counts only when its lead is the same person by ID or passport, not merely the same typed phone:
 * otherwise anyone who typed a traveller's number on a booking would be handed that traveller's invite code.
 */
export async function referrerFor(db: Db, bookingId: string, now: Date): Promise<Referrer | null> {
  const lead = await db.first<{ phone: string | null; name_ar: string; name_en: string; qid: string | null; passport_no: string | null }>(
    `SELECT phone, name_ar, name_en, qid, passport_no FROM pilgrims WHERE booking_id = ? AND is_lead = 1`, bookingId)
  const key = phoneKey(lead?.phone)
  if (!lead || !key) return null
  const today = qatarDate(now)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return null
  const travelled = await db.first(
    `SELECT 1 AS one FROM bookings b JOIN trips t ON t.id = b.trip_id JOIN pilgrims p ON p.booking_id = b.id
      WHERE p.is_lead = 1 AND ${KEY_OF('p.phone')} = ? AND ${TRAVELLED('b', 't', today)}
        AND (b.id = ? OR (? != '' AND p.qid = ?) OR (? != '' AND p.passport_no = ?))`,
    key, bookingId, lead.qid ?? '', lead.qid ?? '', lead.passport_no ?? '', lead.passport_no ?? '')
  return travelled ? { key, nameAr: lead.name_ar, nameEn: lead.name_en } : null
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** AHMAD-K7: the first Latin name, then two characters that are hard to misread. */
export function makeCode(nameEn: string, random: () => number = Math.random): string {
  const stem = (nameEn ?? '').normalize('NFKD').toUpperCase().replace(/[^A-Z ]/g, '').trim().split(/\s+/)[0]?.slice(0, 6) || 'SIRAJ'
  const tail = Array.from({ length: 2 }, () => ALPHABET[Math.floor(random() * ALPHABET.length)]).join('')
  return `${stem.length >= 2 ? stem : 'SIRAJ'}-${tail}`
}

export interface ReferralCode { id: string; code: string; amount: number; active: number; referrer_key: string; referrer_name: string | null }

/** The inviter's code, made on first sight. One per phone key, whatever booking they look from. */
export async function ensureReferralCode(db: Db, r: Referrer): Promise<ReferralCode> {
  const existing = await db.first<ReferralCode>(`SELECT id, code, amount, active, referrer_key, referrer_name FROM coupons WHERE kind = 'referral' AND referrer_key = ?`, r.key)
  if (existing) return existing
  const { off } = await referralSettings(db)
  const firstName = r.nameAr.trim().split(/\s+/)[0] || null
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = makeCode(attempt < 4 ? r.nameEn : '')
    await db.run(
      `INSERT INTO coupons (id, code, amount, kind, referrer_key, referrer_name, note)
       SELECT ?, ?, ?, 'referral', ?, ?, 'ادعُ أهلك'
        WHERE NOT EXISTS (SELECT 1 FROM coupons WHERE code = ? COLLATE NOCASE)
          AND NOT EXISTS (SELECT 1 FROM coupons WHERE kind = 'referral' AND referrer_key = ?)`,
      crypto.randomUUID(), code, off, r.key, firstName, code, r.key)
    const made = await db.first<ReferralCode>(`SELECT id, code, amount, active, referrer_key, referrer_name FROM coupons WHERE kind = 'referral' AND referrer_key = ?`, r.key)
    if (made) return made
  }
  throw new Error('referral code: no free code')
}

// ---------- The relative's side ----------

/**
 * Extra rules for a referral code, on top of the ordinary coupon checks: the phone is new to us (no booking
 * that was not cancelled or left to expire) and is not the inviter's own.
 */
export async function referralAllowed(db: Db, referrerKey: string, phone: string | null | undefined): Promise<boolean> {
  const key = phoneKey(phone)
  if (!key || key === referrerKey) return false
  const known = await db.first(
    `SELECT 1 AS one FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
      WHERE ${KEY_OF('p.phone')} = ? AND b.status NOT IN ('expired', 'cancelled')`, key)
  return !known
}

// ---------- The inviter's side ----------

/**
 * Writes the rewards that are now earned: a referred booking that is paid and whose trip has left, up to the
 * yearly cap per inviter. Safe to run any number of times (one reward per referred booking).
 */
export async function settleRewards(db: Db, now: Date, referrerKey?: string): Promise<number> {
  const today = qatarDate(now)
  const { reward, cap } = await referralSettings(db)
  const due = await db.all<{ booking_id: string; coupon_id: string; referrer_key: string; depart_date: string }>(
    `SELECT b.id AS booking_id, c.id AS coupon_id, c.referrer_key, t.depart_date
       FROM booking_adjustments a JOIN coupons c ON c.id = a.coupon_id AND c.kind = 'referral'
       JOIN bookings b ON b.id = a.booking_id JOIN trips t ON t.id = b.trip_id
      WHERE ${TRAVELLED('b', 't', today)} ${referrerKey ? 'AND c.referrer_key = ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM referral_rewards r WHERE r.referred_booking_id = b.id)
      ORDER BY t.depart_date, b.created_at`, ...(referrerKey ? [referrerKey] : []))
  let written = 0
  for (const d of due) {
    const year = d.depart_date.slice(0, 4)
    const r = await db.run(
      `INSERT INTO referral_rewards (id, coupon_id, referrer_key, referred_booking_id, amount, year)
       SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM referral_rewards WHERE referrer_key = ? AND year = ?) < ?
       ON CONFLICT (referred_booking_id) DO NOTHING`,
      crypto.randomUUID(), d.coupon_id, d.referrer_key, d.booking_id, reward, year, d.referrer_key, year, cap)
    written += r.changes
  }
  return written
}

const SPENT = `(SELECT COALESCE(-SUM(a.amount), 0) FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id
                 WHERE a.kind = 'referral' AND a.phone_key = ? AND b.status IN ${LIVE})`
const EARNED = `(SELECT COALESCE(SUM(amount), 0) FROM referral_rewards WHERE referrer_key = ?)`

/** Credit the inviter can still spend. */
export async function availableCredit(db: Db, key: string): Promise<number> {
  if (!key) return 0
  const row = await db.first<{ v: number }>(`SELECT ${EARNED} - ${SPENT} AS v`, key, key)
  return Math.max(0, row?.v ?? 0)
}

export const creditReason = 'رصيد «ادعُ أهلك»'

/**
 * Statements that take the inviter's credit off a booking being created, run in its batch after the discount.
 * The row lands only while the credit is still there (two bookings at once cannot spend it twice), and never
 * takes the booking below zero. The caller adds the final-value update after it.
 */
export function creditStatement(o: { bookingId: string; key: string; amount: number }): SqlStatement | null {
  if (!o.key || o.amount <= 0) return null
  return {
    sql: `INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, phone_key)
          SELECT ?, ?, ?, 'referral', ?, ? WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?)
            AND ${EARNED} - ${SPENT} >= ?`,
    params: [crypto.randomUUID(), o.bookingId, -o.amount, creditReason, o.key, o.bookingId, o.key, o.key, o.amount],
  }
}

// ---------- Credit the office applies ----------

/**
 * A booking made on the website with a phone that has credit, but not by someone signed in with that phone, does not
 * spend the credit by itself: anyone can type someone else's number. The owner sees it here and applies it once the
 * phone's owner has confirmed. Null when there is nothing to apply.
 */
export async function pendingCredit(db: Db, bookingId: string, now: Date): Promise<{ amount: number } | null> {
  const b = await db.first<{ status: string; amount: number | null; phone: string | null; has_credit: number }>(
    `SELECT b.status, b.amount, (SELECT phone FROM pilgrims WHERE booking_id = b.id ORDER BY is_lead DESC, created_at LIMIT 1) AS phone,
            EXISTS (SELECT 1 FROM booking_adjustments WHERE booking_id = b.id AND kind = 'referral') AS has_credit
       FROM bookings b WHERE b.id = ?`, bookingId)
  if (!b || b.has_credit || b.amount == null || !['pending', 'review', 'paid'].includes(b.status)) return null
  const key = phoneKey(b.phone)
  if (!key) return null
  await settleRewards(db, now, key)
  const amount = Math.min(await availableCredit(db, key), Math.max(0, b.amount))
  return amount > 0 ? { amount } : null
}

export type CreditResult = { ok: true; amount: number } | { ok: false; error: 'none' }

/** The owner applies the lead phone's credit to a live booking, after checking with the phone's owner. */
export async function applyCreditToBooking(db: Db, bookingId: string, staffId: string, now: Date): Promise<CreditResult> {
  const pending = await pendingCredit(db, bookingId, now)
  if (!pending) return { ok: false, error: 'none' }
  const b = await db.first<{ amount: number; adj: number; phone: string | null }>(
    `SELECT b.amount, (SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = b.id) AS adj,
            (SELECT phone FROM pilgrims WHERE booking_id = b.id ORDER BY is_lead DESC, created_at LIMIT 1) AS phone
       FROM bookings b WHERE b.id = ?`, bookingId)
  const spend = b && creditStatement({ bookingId, key: phoneKey(b.phone), amount: pending.amount })
  if (!b || !spend) return { ok: false, error: 'none' }
  await db.batch([
    spend,
    { sql: `UPDATE bookings SET amount = ? + (SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = ?) WHERE id = ?`, params: [b.amount - b.adj, bookingId, bookingId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.credit', 'booking', ?, ?)`, params: [crypto.randomUUID(), staffId, bookingId, JSON.stringify({ amount: pending.amount })] },
  ])
  const landed = await db.first(`SELECT 1 AS one FROM booking_adjustments WHERE booking_id = ? AND kind = 'referral'`, bookingId)
  return landed ? { ok: true, amount: pending.amount } : { ok: false, error: 'none' }
}

// ---------- Invite link opens ----------

const BOT = /bot|crawl|spider|preview|whatsapp|facebookexternalhit|telegram|slack|discord|twitter|linkedin|skype|curl|wget|python|headless/i

/** Counts a human open of an invite link, once per visitor per day. Link-preview fetchers do not count. */
export async function recordOpen(db: Db, couponId: string, o: { ip: string; userAgent: string; now: Date }): Promise<boolean> {
  if (!o.userAgent || BOT.test(o.userAgent)) return false
  const day = qatarDate(o.now)
  const raw = new TextEncoder().encode(`${o.ip}|${o.userAgent}|${day}|${couponId}`)
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw))).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')
  const r = await db.run(`INSERT INTO referral_opens (coupon_id, day, visitor) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, couponId, day, hash)
  return r.changes > 0
}

export async function codeForLink(db: Db, code: string) {
  return db.first<ReferralCode>(
    `SELECT id, code, amount, active, referrer_key, referrer_name FROM coupons WHERE kind = 'referral' AND code = ? COLLATE NOCASE`, code)
}

// ---------- What the inviter and the office see ----------

export interface InviteRow { booking_id: string; number: string; name: string | null; trip: string; status: string; depart_date: string; travelled: number; reward: number | null }

/** The relatives who booked with one code, newest first. */
export function invitesOf(db: Db, couponId: string, now: Date) {
  const today = qatarDate(now)
  return db.all<InviteRow>(
    `SELECT b.id AS booking_id, b.number, (SELECT name_ar FROM pilgrims WHERE booking_id = b.id AND is_lead = 1) AS name,
            t.name AS trip, b.status, t.depart_date, (${TRAVELLED('b', 't', today)}) AS travelled,
            (SELECT amount FROM referral_rewards WHERE referred_booking_id = b.id) AS reward
       FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id JOIN trips t ON t.id = b.trip_id
      WHERE a.coupon_id = ? ORDER BY b.created_at DESC`, couponId)
}

export interface InviterSummary { code: ReferralCode; invited: number; travelled: number; credit: number; opens: number }

export async function inviterSummary(db: Db, code: ReferralCode, now: Date): Promise<InviterSummary> {
  await settleRewards(db, now, code.referrer_key)
  const rows = await invitesOf(db, code.id, now)
  const opens = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM referral_opens WHERE coupon_id = ?`, code.id)
  return {
    code,
    invited: rows.filter((r) => r.status !== 'expired' && r.status !== 'cancelled').length,
    travelled: rows.filter((r) => r.travelled).length,
    credit: await availableCredit(db, code.referrer_key),
    opens: opens?.n ?? 0,
  }
}

export interface ReferralLine {
  coupon_id: string; code: string; inviter: string | null; booking_id: string; number: string; relative: string | null
  status: string; travelled: number; reward: number | null; created_at: string
}

/** Every referred booking, for /admin/referrals. Amounts are read only for the admin. */
export async function referralOverview(db: Db, now: Date) {
  await settleRewards(db, now)
  const today = qatarDate(now)
  const [lines, totals] = await Promise.all([
    db.all<ReferralLine>(
      `SELECT c.id AS coupon_id, c.code, c.referrer_name AS inviter, b.id AS booking_id, b.number, b.status, b.created_at,
              (SELECT name_ar FROM pilgrims WHERE booking_id = b.id AND is_lead = 1) AS relative,
              (${TRAVELLED('b', 't', today)}) AS travelled,
              (SELECT amount FROM referral_rewards WHERE referred_booking_id = b.id) AS reward
         FROM booking_adjustments a JOIN coupons c ON c.id = a.coupon_id AND c.kind = 'referral'
         JOIN bookings b ON b.id = a.booking_id JOIN trips t ON t.id = b.trip_id
        ORDER BY b.created_at DESC LIMIT 300`),
    db.first<{ codes: number; opens: number; off: number; rewards: number; spent: number }>(
      `SELECT (SELECT COUNT(*) FROM coupons WHERE kind = 'referral') AS codes,
              (SELECT COUNT(*) FROM referral_opens) AS opens,
              (SELECT COALESCE(-SUM(a.amount), 0) FROM booking_adjustments a JOIN coupons c ON c.id = a.coupon_id AND c.kind = 'referral'
                 JOIN bookings b ON b.id = a.booking_id WHERE b.status IN ${LIVE}) AS off,
              (SELECT COALESCE(SUM(amount), 0) FROM referral_rewards) AS rewards,
              (SELECT COALESCE(-SUM(a.amount), 0) FROM booking_adjustments a JOIN bookings b ON b.id = a.booking_id
                WHERE a.kind = 'referral' AND b.status IN ${LIVE}) AS spent`),
  ])
  return {
    lines,
    codes: totals?.codes ?? 0,
    opens: totals?.opens ?? 0,
    booked: lines.filter((l) => l.status !== 'expired' && l.status !== 'cancelled').length,
    travelled: lines.filter((l) => l.travelled).length,
    money: { off: totals?.off ?? 0, rewards: totals?.rewards ?? 0, spent: totals?.spent ?? 0 },
  }
}
