import { ROOM_TYPES, normalizeDigits, toAsciiDigits, type RoomType, type Service } from './rules'
import { site as arSite } from '@/i18n/dict/ar/site'

export interface PersonInput {
  name_ar: string
  name_en: string
  nationality: string
  gender: 'male' | 'female'
  birth_date: string
  /** Lives in Qatar with a residence permit. False for a visitor travelling on a passport only. */
  resident?: boolean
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
  /** A discount code typed on the form; applied only when it beats the group discount. */
  coupon?: string
}

/**
 * Field problems are codes (ADR-011): the pilgrim form shows them with `t('site.validation.<code>')` in the visitor's
 * language, createBooking turns them into text in the booking's language, and the staff screens use the Arabic
 * through `personErrors`. `maxCompanions` takes `{max}`.
 */
export type ValidationCode = keyof typeof arSite.validation
type Issues = Record<string, ValidationCode>

/** The Arabic text of a code (staff screens and older callers). */
export function arabicError(code: ValidationCode): string {
  return arSite.validation[code].replace('{max}', String(MAX_COMPANIONS))
}
const toArabic = (issues: Issues): Record<string, string> =>
  Object.fromEntries(Object.entries(issues).map(([k, code]) => [k, arabicError(code)]))

const SERVICES: Service[] = ['trip', 'trip_visa', 'visa_only']
export const MAX_COMPANIONS = 9

/** A real calendar date written YYYY-MM-DD. */
function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** Digits only, with +974 added to a bare 8-digit Qatari number and 00 read as +. */
export function cleanPhone(value?: string): string | undefined {
  if (!value) return undefined
  const raw = normalizeDigits(value)
  const digits = raw.replace(/\D/g, '')
  if (!digits) return undefined
  if (raw.startsWith('+')) return `+${digits}`
  if (digits.startsWith('00')) return `+${digits.slice(2)}`
  if (digits.length === 8) return `+974${digits}`
  return `+${digits}`
}

export function cleanPerson(person: PersonInput): PersonInput {
  return {
    ...person,
    name_ar: (person.name_ar ?? '').trim().replace(/\s+/g, ' '),
    name_en: (person.name_en ?? '').trim().replace(/\s+/g, ' ').toUpperCase(),
    nationality: (person.nationality ?? '').trim(),
    birth_date: toAsciiDigits(person.birth_date ?? '').trim(),
    passport_expiry: toAsciiDigits(person.passport_expiry ?? '').trim(),
    passport_no: normalizeDigits(person.passport_no ?? '').toUpperCase(),
    qid: person.qid ? normalizeDigits(person.qid) || undefined : undefined,
    phone: cleanPhone(person.phone),
    emergency_phone: cleanPhone(person.emergency_phone),
    emergency_name: person.emergency_name?.trim() || undefined,
    relation: person.relation?.trim() || undefined,
  }
}

/** Field problems (codes) for one cleaned person, keyed by field name. `today` is YYYY-MM-DD. */
export function personIssues(p: PersonInput, isLead: boolean, today: string): Issues {
  const errors: Issues = {}
  const need = (key: keyof PersonInput) => { if (!p[key]) errors[key] = 'required' }
  need('name_ar'); need('name_en'); need('nationality'); need('passport_no')
  if (p.name_en && !/^[A-Z][A-Z .'-]+$/.test(p.name_en)) errors.name_en = 'nameEnLatin'
  if (p.gender !== 'male' && p.gender !== 'female') errors.gender = 'required'
  if (!isDate(p.birth_date) || p.birth_date > today || p.birth_date < '1900-01-01') errors.birth_date = 'birthDate'
  if (!isDate(p.passport_expiry)) errors.passport_expiry = 'passportExpiry'
  else if (p.passport_expiry < today) errors.passport_expiry = 'passportExpired'
  if (p.passport_no && !/^[A-Z0-9]{5,12}$/.test(p.passport_no)) errors.passport_no = 'passportNo'
  if (p.qid && !/^[23]\d{10}$/.test(p.qid)) errors.qid = 'qidDigits'
  else if (p.resident === true && !p.qid) errors.qid = 'qidOrVisitor'
  const phoneOk = (v?: string) => !!v && v.replace(/\D/g, '').length >= 10
  if (isLead) {
    if (!p.phone) errors.phone = 'required'
    else if (!phoneOk(p.phone)) errors.phone = 'phoneIncomplete'
    // The emergency contact is optional; a number, when given, must be usable.
    if (p.emergency_phone && !phoneOk(p.emergency_phone)) errors.emergency_phone = 'phoneIncomplete'
  } else need('relation')
  return errors
}

/** Field errors for one cleaned person in Arabic (staff screens), keyed by field name. */
export function personErrors(p: PersonInput, isLead: boolean, today: string): Record<string, string> {
  return toArabic(personIssues(p, isLead, today))
}

/** Every field problem (codes) in a registration; people must already be cleaned, lead first. */
export function registrationIssues(input: RegistrationInput, people: PersonInput[], today: string): Issues {
  const fields: Issues = {}
  if (!SERVICES.includes(input.service)) fields.service = 'service'
  if (input.roomType != null && !ROOM_TYPES.includes(input.roomType)) fields.roomType = 'roomType'
  if (input.payMethod !== 'fawran' && input.payMethod !== 'cash') fields.payMethod = 'payMethod'
  if (input.acceptedTerms !== true) fields.acceptedTerms = 'acceptTerms'
  if (people.length - 1 > MAX_COMPANIONS) fields.companions = 'maxCompanions'
  const prefix = (i: number) => (i === 0 ? '' : `companions.${i - 1}.`)
  people.forEach((p, i) => {
    for (const [key, code] of Object.entries(personIssues(p, i === 0, today))) fields[prefix(i) + key] = code
  })
  const seen = new Set<string>()
  people.forEach((p, i) => {
    if (p.passport_no && seen.has(p.passport_no)) fields[prefix(i) + 'passport_no'] = 'passportDuplicate'
    seen.add(p.passport_no)
  })
  return fields
}

/** Every field error in a registration in Arabic; people must already be cleaned, lead first. */
export function registrationErrors(input: RegistrationInput, people: PersonInput[], today: string): Record<string, string> {
  return toArabic(registrationIssues(input, people, today))
}
