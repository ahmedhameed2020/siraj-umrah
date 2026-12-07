/**
 * What the «سراج الحرمين» Chrome extension types into the Saudi e-visa form (ksavisa.sa/visa/tourism/apply)
 * for one pilgrim. The extension only fills: staff review every page and press next, submit and pay themselves.
 */
import type { Db } from './db'
import { iso3For } from './mrz'

const COUNTRY: Record<string, { ar: string; en: string }> = {
  QAT: { ar: 'قطر', en: 'Qatar' }, EGY: { ar: 'مصر', en: 'Egypt' }, SDN: { ar: 'السودان', en: 'Sudan' }, SYR: { ar: 'سوريا', en: 'Syria' },
  JOR: { ar: 'الأردن', en: 'Jordan' }, PSE: { ar: 'فلسطين', en: 'Palestine' }, LBN: { ar: 'لبنان', en: 'Lebanon' }, YEM: { ar: 'اليمن', en: 'Yemen' },
  IRQ: { ar: 'العراق', en: 'Iraq' }, TUN: { ar: 'تونس', en: 'Tunisia' }, MAR: { ar: 'المغرب', en: 'Morocco' }, DZA: { ar: 'الجزائر', en: 'Algeria' },
  LBY: { ar: 'ليبيا', en: 'Libya' }, MRT: { ar: 'موريتانيا', en: 'Mauritania' }, SOM: { ar: 'الصومال', en: 'Somalia' },
  KWT: { ar: 'الكويت', en: 'Kuwait' }, BHR: { ar: 'البحرين', en: 'Bahrain' }, OMN: { ar: 'عمان', en: 'Oman' }, ARE: { ar: 'الإمارات', en: 'United Arab Emirates' },
  IND: { ar: 'الهند', en: 'India' }, PAK: { ar: 'باكستان', en: 'Pakistan' }, BGD: { ar: 'بنغلاديش', en: 'Bangladesh' }, LKA: { ar: 'سريلانكا', en: 'Sri Lanka' },
  NPL: { ar: 'نيبال', en: 'Nepal' }, PHL: { ar: 'الفلبين', en: 'Philippines' }, IDN: { ar: 'إندونيسيا', en: 'Indonesia' }, IRN: { ar: 'إيران', en: 'Iran' },
  TUR: { ar: 'تركيا', en: 'Turkey' }, AFG: { ar: 'أفغانستان', en: 'Afghanistan' }, ETH: { ar: 'إثيوبيا', en: 'Ethiopia' }, ERI: { ar: 'إريتريا', en: 'Eritrea' },
  NGA: { ar: 'نيجيريا', en: 'Nigeria' }, KEN: { ar: 'كينيا', en: 'Kenya' }, GBR: { ar: 'المملكة المتحدة', en: 'United Kingdom' }, USA: { ar: 'الولايات المتحدة', en: 'United States' },
}

// A word that only makes sense with the one after it: عبد الحميد, ABDEL HAMID, AL ALI.
const JOINS_NEXT = new Set(['عبد', 'ابو', 'أبو', 'ABD', 'ABDEL', 'ABDUL', 'ABDOU', 'ABU', 'ABOU', 'AL', 'EL'])

export interface NameParts { first: string; middle: string; grandfather: string; last: string; overflow?: string }

/** The portal takes at most 15 letters in each name box. */
const NAME_BOX = 15

export function splitName(full: string): NameParts {
  const words = full.trim().split(/\s+/).filter(Boolean).map((w) => w.toUpperCase())
  const groups: string[] = []
  for (let i = 0; i < words.length; i++) {
    if (JOINS_NEXT.has(words[i]) && i + 1 < words.length) { groups.push(`${words[i]} ${words[i + 1]}`); i++ } else groups.push(words[i])
  }
  if (!groups.length) return { first: '', middle: '', grandfather: '', last: '' }
  if (groups.length === 1) return { first: groups[0], middle: '', grandfather: '', last: groups[0] }
  const middleGroups = groups.slice(2, -1)
  const kept: string[] = []
  for (const g of middleGroups) { if ([...kept, g].join(' ').length <= NAME_BOX) kept.push(g); else break }
  const rest = middleGroups.slice(kept.length).join(' ')
  const parts: NameParts = { first: groups[0], middle: groups.length > 2 ? groups[1] : '', grandfather: kept.join(' '), last: groups[groups.length - 1] }
  return rest ? { ...parts, overflow: rest } : parts
}

const CODES = ['974', '966', '971', '965', '973', '968', '20', '249', '963', '962', '970', '961', '967', '964', '216', '212', '213', '218', '222', '252', '91', '92', '880', '94', '977', '63', '62', '98', '90', '93', '251', '291', '234', '254', '44', '1']

export function splitPhone(phone: string | null): { code: string; number: string } {
  const digits = (phone ?? '').replace(/[^\d]/g, '')
  if (!digits) return { code: '', number: '' }
  const code = CODES.find((c) => digits.startsWith(c) && digits.length - c.length >= 6) ?? ''
  return { code, number: digits.slice(code.length) }
}

type Pilgrim = { id: string; name_ar: string; name_en: string; nationality: string; gender: string; birth_date: string; passport_no: string; passport_expiry: string; phone: string | null; qid: string | null }
type Details = Partial<Record<'marital_status' | 'occupation' | 'religion' | 'birth_place' | 'passport_issue_date' | 'passport_type' | 'residence_expiry' | 'city' | 'address' | 'postcode' | 'po_box' | 'email', string | null>> | null

/** A resident of Qatar applies as a GCC resident; a visitor lives in their own country and has no residence to show. */
export function visaFormData(p: Pilgrim, d: Details, trip: { depart_date: string; makkah_hotel: string | null }, docs: { id: string; kind: string }[], resident = true) {
  const country = COUNTRY[iso3For(p.nationality) ?? ''] ?? null
  const file = (kind: string) => docs.find((x) => x.kind === kind)?.id ?? null
  const f = {
    pilgrim_id: p.id,
    label: p.name_ar,
    arrival_date: trip.depart_date,
    resident,
    residence_country: resident ? COUNTRY.QAT : country,
    nationality: country,
    name_en: splitName(p.name_en ?? ''),
    // The Arabic boxes take Arabic letters only: a name written in Latin letters is left for staff.
    name_ar: /[\u0600-\u06FF]/.test(p.name_ar ?? '') ? splitName(p.name_ar) : { first: '', middle: '', grandfather: '', last: '' },
    phone: splitPhone(p.phone),
    email: d?.email ?? '',
    gender: p.gender,
    marital_status: d?.marital_status ?? '',
    occupation: d?.occupation ?? '',
    birth_date: p.birth_date,
    religion: d?.religion ?? '',
    passport_type: d?.passport_type ?? 'normal',
    passport_no: (p.passport_no ?? '').toUpperCase(),
    passport_country: country,
    birth_place: d?.birth_place ?? '',
    passport_issue_date: d?.passport_issue_date ?? '',
    passport_expiry: p.passport_expiry,
    residence_id: p.qid ?? '',
    residence_expiry: d?.residence_expiry ?? '',
    city: d?.city ?? '',
    postcode: d?.postcode ?? '',
    po_box: d?.po_box ?? '',
    saudi_address: trip.makkah_hotel ? `${trip.makkah_hotel}، مكة المكرمة` : '',
    files: { photo: file('photo'), passport: file('passport'), residence: file('residence') },
  }
  const required = ([
    ['name_en', f.name_en.first], ['nationality', f.nationality], ['phone', f.phone.number], ['email', f.email], ['occupation', f.occupation],
    ['passport_no', f.passport_no], ['birth_place', f.birth_place], ['residence_id', f.residence_id], ['city', f.city], ['postcode', f.postcode],
    ['po_box', f.po_box], ['saudi_address', f.saudi_address], ['photo', f.files.photo], ['passport_file', f.files.passport], ['residence_file', f.files.residence],
  ] as [string, unknown][]).filter(([k]) => resident || (k !== 'residence_id' && k !== 'residence_file'))
  // Checks before filling: what would get the application refused.
  const addMonths = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10) }
  const warnings: string[] = []
  const arrive = trip.depart_date
  if (p.passport_expiry && arrive && p.passport_expiry < addMonths(arrive, 6)) warnings.push('passport_6_months')
  if (p.birth_date && arrive && addMonths(p.birth_date, 18 * 12) > arrive) warnings.push('minor')
  if (resident && f.residence_expiry && arrive && f.residence_expiry < arrive) warnings.push('residence_expires')
  if (!/[\u0600-\u06FF]/.test(p.name_ar ?? '')) warnings.push('no_arabic_name')
  if (f.name_en.overflow || f.name_ar.overflow || [f.name_en.first, f.name_en.last, f.name_ar.first, f.name_ar.last].some((x) => x.length > NAME_BOX)) warnings.push('name_too_long')
  return { ...f, warnings, missing: required.filter(([, v]) => !v).map(([k]) => k) }
}


/** Applications still to be typed into the portal: waiting, being worked on, or failed and to try again. */
const TO_FILL = `('queued', 'submitting', 'failed')`

export async function extensionTrips(db: Db) {
  return db.all<{ id: string; name: string; depart_date: string; waiting: number }>(
    `SELECT t.id, t.name, t.depart_date, COUNT(a.id) AS waiting FROM trips t JOIN visa_applications a ON a.trip_id = t.id
     WHERE a.status IN ${TO_FILL} GROUP BY t.id ORDER BY t.depart_date`)
}

export async function extensionPilgrims(db: Db, tripId: string) {
  return db.all<{ pilgrim_id: string; name_ar: string; name_en: string; number: string; status: string }>(
    `SELECT p.id AS pilgrim_id, p.name_ar, p.name_en, b.number, a.status FROM visa_applications a
     JOIN pilgrims p ON p.id = a.pilgrim_id JOIN bookings b ON b.id = a.booking_id
     WHERE a.trip_id = ? AND a.status IN ${TO_FILL} ORDER BY b.number, p.is_lead DESC, p.name_ar`, tripId)
}

/** Any pilgrim on a booking that includes the visa, by booking number, prepared in the visa centre or not. */
export async function extensionBooking(db: Db, number: string) {
  return db.all<{ pilgrim_id: string; name_ar: string; name_en: string; number: string; status: string }>(
    `SELECT p.id AS pilgrim_id, p.name_ar, p.name_en, b.number, COALESCE(a.status, 'none') AS status FROM bookings b
     JOIN pilgrims p ON p.booking_id = b.id
     LEFT JOIN visa_applications a ON a.pilgrim_id = p.id AND a.status NOT IN ('rejected', 'withdrawn')
     WHERE b.number = ? AND b.service IN ('trip_visa', 'visa_only') AND b.status NOT IN ('cancelled', 'expired')
     ORDER BY p.is_lead DESC, p.name_ar`, number.trim().toUpperCase())
}

export async function extensionForm(db: Db, pilgrimId: string) {
  const p = await db.first<Pilgrim & { trip_id: string; depart_date: string; resident: number }>(
    `SELECT p.id, p.resident, p.name_ar, p.name_en, p.nationality, p.gender, p.birth_date, p.passport_no, p.passport_expiry, p.phone, p.qid, b.trip_id, t.depart_date
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id WHERE p.id = ?`, pilgrimId)
  if (!p) return null
  const [d, hotel, docs] = await Promise.all([
    db.first<NonNullable<Details>>('SELECT * FROM pilgrim_visa_details WHERE pilgrim_id = ?', pilgrimId),
    db.first<{ name: string }>(`SELECT name FROM hotels WHERE trip_id = ? AND city = 'makkah' ORDER BY rowid LIMIT 1`, p.trip_id),
    db.all<{ id: string; kind: string }>(`SELECT id, kind FROM documents WHERE pilgrim_id = ? AND kind IN ('photo', 'passport', 'residence') AND status != 'unclear' ORDER BY created_at DESC`, pilgrimId),
  ])
  // A visa issued before on the same passport lets the portal's «تجربة أسرع» bring back their details.
  const past = await db.first<{ visa_no: string }>(
    `SELECT a.visa_no FROM visa_applications a JOIN pilgrims q ON q.id = a.pilgrim_id
     WHERE a.visa_no IS NOT NULL AND UPPER(REPLACE(q.passport_no, ' ', '')) = UPPER(REPLACE(?, ' ', '')) ORDER BY a.issued_at DESC LIMIT 1`, p.passport_no)
  return { ...visaFormData(p, d, { depart_date: p.depart_date, makkah_hotel: hotel?.name ?? null }, docs, p.resident === 1), previous_visa_no: past?.visa_no ?? null }
}

/** For the extension's dashboard: each open trip's visa pilgrims, counted by where their application stands. */
export async function extensionSummary(db: Db) {
  return db.all<{ id: string; name: string; depart_date: string; total: number; none: number; queued: number; failed: number; submitted: number; issued: number; rejected: number }>(
    `SELECT t.id, t.name, t.depart_date, COUNT(p.id) AS total,
       SUM(CASE WHEN a.id IS NULL THEN 1 ELSE 0 END) AS none,
       SUM(CASE WHEN a.status IN ('queued', 'submitting', 'uncertain') THEN 1 ELSE 0 END) AS queued,
       SUM(CASE WHEN a.status = 'failed' THEN 1 ELSE 0 END) AS failed,
       SUM(CASE WHEN a.status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
       SUM(CASE WHEN a.status = 'issued' THEN 1 ELSE 0 END) AS issued,
       SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) AS rejected
     FROM trips t JOIN bookings b ON b.trip_id = t.id JOIN pilgrims p ON p.booking_id = b.id
     LEFT JOIN visa_applications a ON a.pilgrim_id = p.id AND a.trip_id = t.id AND a.status != 'withdrawn'
     WHERE b.service IN ('trip_visa', 'visa_only') AND b.status NOT IN ('cancelled', 'expired') AND t.depart_date >= date('now', '-7 day')
     GROUP BY t.id ORDER BY t.depart_date`)
}
