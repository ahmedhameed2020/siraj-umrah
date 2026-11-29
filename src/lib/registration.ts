import { hashSecret, newAccessCode } from './auth'
import type { Db, SqlStatement } from './db'
import {
  ROOM_TYPES, ageOn, bookingNumber, capacity, holdUntil, normalizeDigits, passportOk, quote, toAsciiDigits, type RoomType, type Service,
} from './rules'
import { SEAT_HOLDING, getPriceTable, getTrip, qatarDate } from './trips'

export interface PersonInput {
  name_ar: string
  name_en: string
  nationality: string
  gender: 'male' | 'female'
  birth_date: string
  qid?: string
  passport_no: string
  passport_expiry: string
  phone?: string
  has_whatsapp?: boolean
  emergency_name?: string
  emergency_phone?: string
  needs_assistance?: boolean
  /** Relation to the lead pilgrim; companions only. */
  relation?: string
}

export interface RegistrationInput {
  tripId: string
  service: Service
  roomType?: RoomType
  payMethod: 'fawran' | 'cash'
  lead: PersonInput
  companions: PersonInput[]
  acceptedTerms: boolean
}

export type RegistrationResult =
  | { ok: true; bookingId: string; number: string; accessCode: string; amount: number | null }
  | { ok: false; error: 'trip_closed' | 'trip_full' | 'duplicate_passport' }
  | { ok: false; error: 'invalid'; fields: Record<string, string> }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const REQUIRED = 'هذه الخانة مطلوبة'
const ADULT_AGE = 18
const SERVICES: Service[] = ['trip', 'trip_visa', 'visa_only']

function clean(person: PersonInput): PersonInput {
  const digits = (v?: string) => (v ? normalizeDigits(v) : undefined)
  return {
    ...person,
    name_ar: person.name_ar?.trim() ?? '',
    name_en: person.name_en?.trim() ?? '',
    birth_date: toAsciiDigits(person.birth_date ?? '').trim(),
    passport_expiry: toAsciiDigits(person.passport_expiry ?? '').trim(),
    passport_no: normalizeDigits(person.passport_no ?? '').toUpperCase(),
    qid: digits(person.qid),
    phone: digits(person.phone),
    emergency_phone: digits(person.emergency_phone),
    emergency_name: person.emergency_name?.trim(),
    relation: person.relation?.trim(),
  }
}

function validatePerson(p: PersonInput, isLead: boolean, prefix: string, fields: Record<string, string>) {
  const need = (key: keyof PersonInput) => { if (!p[key]) fields[prefix + key] = REQUIRED }
  need('name_ar'); need('name_en'); need('nationality'); need('passport_no')
  if (p.gender !== 'male' && p.gender !== 'female') fields[prefix + 'gender'] = REQUIRED
  if (!DATE.test(p.birth_date)) fields[prefix + 'birth_date'] = 'اكتب تاريخ الميلاد'
  if (!DATE.test(p.passport_expiry)) fields[prefix + 'passport_expiry'] = 'اكتب تاريخ انتهاء الجواز'
  if (isLead) { need('phone'); need('emergency_name'); need('emergency_phone') } else need('relation')
}

function validate(input: RegistrationInput, people: PersonInput[]): Record<string, string> {
  const fields: Record<string, string> = {}
  if (!SERVICES.includes(input.service)) fields.service = 'اختر الخدمة'
  if (input.service !== 'visa_only' && !ROOM_TYPES.includes(input.roomType as RoomType)) fields.roomType = 'اختر نوع الغرفة'
  if (input.payMethod !== 'fawran' && input.payMethod !== 'cash') fields.payMethod = 'اختر طريقة الدفع'
  if (input.acceptedTerms !== true) fields.acceptedTerms = 'يجب الموافقة على الشروط'
  people.forEach((p, i) => validatePerson(p, i === 0, i === 0 ? '' : `companions.${i - 1}.`, fields))
  const seen = new Set<string>()
  people.forEach((p, i) => {
    if (p.passport_no && seen.has(p.passport_no)) fields[(i === 0 ? '' : `companions.${i - 1}.`) + 'passport_no'] = 'رقم الجواز مكرر في هذا الطلب'
    seen.add(p.passport_no)
  })
  return fields
}

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(', ')

function duplicateFilter(count: number): string {
  return `SELECT 1 FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
          WHERE b.trip_id = ? AND b.status NOT IN ('expired', 'cancelled') AND p.passport_no IN (${placeholders(count)})`
}

export async function createBooking(db: Db, input: RegistrationInput, now: Date): Promise<RegistrationResult> {
  const people = [input.lead, ...(input.companions ?? [])].map(clean)
  const fields = validate(input, people)
  if (Object.keys(fields).length > 0) return { ok: false, error: 'invalid', fields }

  const trip = await getTrip(db, input.tripId)
  if (!trip || trip.status !== 'open' || qatarDate(now) > trip.register_until) return { ok: false, error: 'trip_closed' }

  const lead = people[0]
  if (ageOn(lead.birth_date, trip.depart_date) < ADULT_AGE) {
    return { ok: false, error: 'invalid', fields: { birth_date: 'صاحب الحجز لازم يكون 18 سنة أو أكثر' } }
  }
  const priced = quote(await getPriceTable(db, trip.id), input.service, input.roomType, people.map((p) => p.birth_date), trip.depart_date)
  if (!priced) return { ok: false, error: 'invalid', fields: { roomType: 'هذه الغرفة غير متاحة في هذه الرحلة' } }

  const bookingId = crypto.randomUUID()
  const accessCode = newAccessCode()
  const { hash, salt } = await hashSecret(accessCode)
  const { total: amount, seats } = priced
  const numberPrefix = bookingNumber(input.service, trip.depart_date, 0).slice(0, -3)
  const passports = people.map((p) => p.passport_no)

  // One conditional insert: the booking row appears only if seats remain and no passport is already on the trip.
  const insertBooking: SqlStatement = {
    sql: `INSERT INTO bookings (id, number, trip_id, service, room_type, people_count, seats, amount, pay_method, status, hold_until, code_hash, code_salt)
          SELECT ?, ? || printf('%03d', (SELECT COUNT(*) + 1 FROM bookings WHERE trip_id = ? AND number LIKE ? || '%')),
                 ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?
          WHERE (SELECT COALESCE(SUM(seats), 0) FROM bookings
                 WHERE trip_id = ? AND status IN ${SEAT_HOLDING}) + ? <= ?
            AND NOT EXISTS (${duplicateFilter(passports.length)})`,
    params: [
      bookingId, numberPrefix, trip.id, numberPrefix,
      trip.id, input.service, input.service === 'visa_only' ? null : input.roomType, people.length, seats, amount, input.payMethod,
      seats > 0 ? holdUntil(now) : null, hash, salt,
      trip.id, seats, capacity(trip),
      trip.id, ...passports,
    ],
  }
  const insertPeople: SqlStatement[] = people.map((p, i) => ({
    sql: `INSERT INTO pilgrims (id, booking_id, is_lead, relation, name_ar, name_en, nationality, gender, birth_date, qid,
                                passport_no, passport_expiry, phone, has_whatsapp, emergency_name, emergency_phone, needs_assistance, passport_warning, price, takes_seat)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ?)`,
    params: [
      crypto.randomUUID(), bookingId, i === 0 ? 1 : 0, i === 0 ? null : p.relation ?? null,
      p.name_ar, p.name_en, p.nationality, p.gender, p.birth_date, p.qid ?? null,
      p.passport_no, p.passport_expiry, p.phone ?? null, p.has_whatsapp === false ? 0 : 1,
      p.emergency_name ?? null, p.emergency_phone ?? null, p.needs_assistance ? 1 : 0,
      passportOk(p.passport_expiry, trip.depart_date) ? 0 : 1,
      priced.people[i].price, priced.people[i].takesSeat ? 1 : 0,
      bookingId,
    ],
  }))
  await db.batch([insertBooking, ...insertPeople])

  const created = await db.first<{ number: string }>('SELECT number FROM bookings WHERE id = ?', bookingId)
  if (created) return { ok: true, bookingId, number: created.number, accessCode, amount }

  const duplicate = await db.first(duplicateFilter(passports.length), trip.id, ...passports)
  return { ok: false, error: duplicate ? 'duplicate_passport' : 'trip_full' }
}
