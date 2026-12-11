import { visaNeed } from './visa'
import { checkCoupon, chooseDiscount, discountStatements, finalValue, groupDiscount } from './discounts'
import { availableCredit, creditStatement, settleRewards } from './referrals'
import { phoneKey } from './portal'
import { hashSecret, newAccessCode } from './auth'
import { expireHolds } from './expiry'
import { notifyStatement } from './notifications'
import type { Db, SqlStatement } from './db'
import { isLocale, type Locale } from '@/i18n/config'
import { DICTS } from '@/i18n/dict'
import { makeT } from '@/i18n/t'
import { ageOn, bookingNumber, capacity, holdUntil, passportOk, quote } from './rules'
import { MAX_COMPANIONS, cleanPerson, registrationIssues, type PersonInput, type RegistrationInput, type ValidationCode } from './validation'

export type { PersonInput, RegistrationInput } from './validation'
import { SEAT_HOLDING, getPriceTable, getTrip, qatarDate } from './trips'

export type RegistrationResult =
  | { ok: true; bookingId: string; number: string; accessCode: string; amount: number | null; pilgrims: { id: string; name_ar: string; resident: boolean; ownVisa: boolean }[]
      /** What came off the price, and the code's fate when one was typed: applied, beaten by the group discount, or refused. */
      original?: number | null; discount?: { kind: 'group' | 'coupon'; amount: number } | null; coupon?: 'applied' | 'group_better' | 'refused'
      /** The pilgrim's own «ادعُ أهلك» credit taken off this booking. */
      credit?: number }
  | { ok: false; error: 'trip_closed' | 'trip_full' | 'duplicate_passport' }
  | { ok: false; error: 'invalid'; fields: Record<string, string> }

const ADULT_AGE = 18

/**
 * Field problems as text in the booking's language (ADR-011): the API keeps sending `fields` as words, so the form
 * shows them as they come; the codes stay in src/lib/validation.ts.
 */
function fieldText(issues: Record<string, ValidationCode>, lang: Locale): Record<string, string> {
  const t = makeT(lang, DICTS[lang], DICTS.ar)
  return Object.fromEntries(Object.entries(issues).map(([k, code]) => [k, t(`site.validation.${code}`, { max: MAX_COMPANIONS })]))
}

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(', ')

function duplicateFilter(count: number): string {
  return `SELECT 1 FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
          WHERE b.trip_id = ? AND b.status NOT IN ('expired', 'cancelled') AND p.passport_no IN (${placeholders(count)})`
}

/** `lang`: the language the pilgrim registered in (ADR-011); it picks their push texts and messages. Default Arabic. */
/**
 * `creditKey` is the lead phone (as phoneKey gives it) when the caller has proved the booker holds that phone: a pilgrim
 * signed in with it. Only then does the phone's «ادعُ أهلك» credit come off by itself; otherwise the office applies it.
 */
export async function createBooking(db: Db, input: RegistrationInput, now: Date, options: { lang?: Locale; creditKey?: string } = {}): Promise<RegistrationResult> {
  const lang: Locale = isLocale(options.lang) ? options.lang : 'ar'
  const people: PersonInput[] = [input.lead, ...(input.companions ?? [])].map(cleanPerson)
  const issues = registrationIssues(input, people, qatarDate(now))
  if (Object.keys(issues).length > 0) return { ok: false, error: 'invalid', fields: fieldText(issues, lang) }

  // Holds whose deadline has passed give their seats back before these are counted.
  await expireHolds(db, now)
  const trip = await getTrip(db, input.tripId)
  if (!trip || trip.status !== 'open' || qatarDate(now) > trip.register_until) return { ok: false, error: 'trip_closed' }

  const lead = people[0]
  if (ageOn(lead.birth_date, trip.depart_date) < ADULT_AGE) {
    return { ok: false, error: 'invalid', fields: fieldText({ birth_date: 'leadAdult' }, lang) }
  }
  const priced = quote(await getPriceTable(db, trip.id), input.service, input.roomType ?? undefined, people.map((p) => p.birth_date), trip.depart_date)
  if (!priced) return { ok: false, error: 'invalid', fields: fieldText({ roomType: 'roomUnavailable' }, lang) }

  const bookingId = crypto.randomUUID()
  const accessCode = newAccessCode()
  const { hash, salt } = await hashSecret(accessCode)
  const { total: amount, seats } = priced
  const today = qatarDate(now)
  const group = amount == null ? 0 : groupDiscount(trip, seats)
  const typed = (input.coupon ?? '').trim()
  const coupon = typed ? await checkCoupon(db, typed, { tripId: trip.id, phone: people[0].phone, total: amount, today }) : null
  const chosen = chooseDiscount(group, coupon?.ok ? coupon : null, amount)
  const numberPrefix = bookingNumber(input.service, trip.depart_date, 0).slice(0, -3)
  const passports = people.map((p) => p.passport_no)

  // One conditional insert: the booking row appears only if seats remain and no passport is already on the trip.
  const insertBooking: SqlStatement = {
    sql: `INSERT INTO bookings (id, number, trip_id, service, room_type, people_count, seats, amount, pay_method, status, hold_until, code_hash, code_salt, lang)
          SELECT ?, ? || printf('%03d', (SELECT COUNT(*) + 1 FROM bookings WHERE number LIKE ? || '%')),
                 ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?
          WHERE (SELECT COALESCE(SUM(seats), 0) FROM bookings
                 WHERE trip_id = ? AND status IN ${SEAT_HOLDING}) + ? <= ?
            AND NOT EXISTS (${duplicateFilter(passports.length)})`,
    params: [
      bookingId, numberPrefix, numberPrefix,
      trip.id, input.service, input.service === 'visa_only' ? null : input.roomType ?? null, people.length, seats, amount, input.payMethod,
      seats > 0 ? holdUntil(now, trip.hold_hours) : null, hash, salt, lang,
      trip.id, seats, capacity(trip),
      trip.id, ...passports,
    ],
  }
  const ids = people.map(() => crypto.randomUUID())
  const isResident = (p: PersonInput) => !(p.resident === false || !p.qid)
  const insertPeople: SqlStatement[] = people.map((p, i) => ({
    sql: `INSERT INTO pilgrims (id, booking_id, is_lead, relation, name_ar, name_en, nationality, gender, birth_date, qid,
                                passport_no, passport_expiry, phone, has_whatsapp, emergency_name, emergency_phone, needs_assistance, passport_warning, price, takes_seat, resident)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?)`,
    params: [
      ids[i], bookingId, i === 0 ? 1 : 0, i === 0 ? null : p.relation ?? null,
      p.name_ar, p.name_en, p.nationality, p.gender, p.birth_date, p.qid ?? null,
      p.passport_no, p.passport_expiry, p.phone ?? null, p.has_whatsapp === false ? 0 : 1,
      p.emergency_name ?? null, p.emergency_phone ?? null, p.needs_assistance ? 1 : 0,
      passportOk(p.passport_expiry, trip.depart_date) ? 0 : 1,
      priced.people[i].price, priced.people[i].takesSeat ? 1 : 0, isResident(p) ? 1 : 0,
      bookingId,
    ],
  }))
  const what = input.service === 'visa_only' ? 'تأشيرة فقط' : input.service === 'trip_visa' ? 'رحلة شاملة التأشيرة' : 'رحلة بدون تأشيرة'
  const discount = amount == null ? [] : discountStatements({ bookingId, original: amount, chosen, group, seats, groupOff: trip.group_off, phone: people[0].phone, staffId: null, today })
  // Credit the pilgrim earned by inviting relatives comes off after any discount, never below zero, but only for a
  // booker who proved they hold the phone. Anyone else's booking only tells the office the credit is there.
  const key = phoneKey(people[0].phone)
  if (key && amount != null) await settleRewards(db, now, key)
  const owed = key && amount != null ? Math.min(await availableCredit(db, key), Math.max(0, amount - (chosen?.amount ?? 0))) : 0
  const proven = !!key && options.creditKey === key
  const credit = proven ? owed : 0
  const announce = notifyStatement('booking.created', bookingId, `حجز جديد: ${people[0].name_ar} · ${people.length > 1 ? `${people.length} أفراد` : 'فرد'} · ${what}${owed > 0 && !proven ? ' · لجواله رصيد «ادعُ أهلك» ينتظر المراجعة' : ''}`)
  const spend = amount == null ? null : creditStatement({ bookingId, key, amount: credit })
  const credited = spend && amount != null ? [spend, finalValue(bookingId, amount)] : []
  // A booking that came through an inviter's code tells the office who brought it, once the code really landed.
  const invited = chosen?.kind === 'coupon' && chosen.coupon.kind === 'referral' ? chosen.coupon : null
  const referral = invited ? [notifyStatement('referral.booked', bookingId, `حجز بدعوة من ${invited.referrer_name ?? invited.code}`,
    { sql: 'EXISTS (SELECT 1 FROM booking_adjustments WHERE booking_id = ? AND coupon_id = ?)', params: [bookingId, invited.id] })] : []
  await db.batch([insertBooking, ...insertPeople, ...discount, ...credited, announce, ...referral])

  const created = await db.first<{ number: string; amount: number | null }>('SELECT number, amount FROM bookings WHERE id = ?', bookingId)
  if (created) {
    const pilgrims = people.map((p, i) => ({ id: ids[i], name_ar: p.name_ar, resident: isResident(p), ownVisa: visaNeed(input.service, p.nationality) === 'own' }))
    const landed = !discount.length ? null : await db.first<{ kind: 'group' | 'coupon'; amount: number }>(`SELECT kind, amount FROM booking_adjustments WHERE booking_id = ? AND kind IN ('group', 'coupon')`, bookingId)
    const couponFate = !typed ? undefined : landed?.kind === 'coupon' ? 'applied' as const : coupon?.ok && landed?.kind === 'group' ? 'group_better' as const : 'refused' as const
    return {
      ok: true, bookingId, number: created.number, accessCode, amount: created.amount, pilgrims,
      original: amount, discount: landed ? { kind: landed.kind, amount: -landed.amount } : null, coupon: couponFate,
      credit: !credited.length ? 0 : -((await db.first<{ amount: number }>(`SELECT amount FROM booking_adjustments WHERE booking_id = ? AND kind = 'referral'`, bookingId))?.amount ?? 0),
    }
  }

  const duplicate = await db.first(duplicateFilter(passports.length), trip.id, ...passports)
  return { ok: false, error: duplicate ? 'duplicate_passport' : 'trip_full' }
}
