/**
 * Reads the two machine-readable lines at the bottom of a passport (ICAO 9303, TD3: 2 × 44 characters).
 * Text usually comes from on-device OCR, so it is noisy: the strip is found among other lines, letters read
 * in place of digits are fixed, and every field with a check digit is kept only if that digit matches.
 */
import type { DateParts } from '@/components/register/DateField'

export interface MrzRead {
  passport_no?: string
  name_en?: string
  iso3?: string
  nationality?: string
  gender?: 'male' | 'female'
  birth?: DateParts
  expiry?: DateParts
}

const NATIONALITY_BY_ISO3: Record<string, string> = {
  QAT: 'قطري', EGY: 'مصري', SDN: 'سوداني', SYR: 'سوري', JOR: 'أردني', PSE: 'فلسطيني', LBN: 'لبناني', YEM: 'يمني',
  IRQ: 'عراقي', TUN: 'تونسي', MAR: 'مغربي', DZA: 'جزائري', LBY: 'ليبي', MRT: 'موريتاني', SOM: 'صومالي', SAU: 'سعودي',
  KWT: 'كويتي', BHR: 'بحريني', OMN: 'عُماني', ARE: 'إماراتي', IND: 'هندي', PAK: 'باكستاني', BGD: 'بنغلاديشي',
  LKA: 'سريلانكي', NPL: 'نيبالي', PHL: 'فلبيني', IDN: 'إندونيسي', IRN: 'إيراني', TUR: 'تركي', AFG: 'أفغاني',
  ETH: 'إثيوبي', ERI: 'إريتري', NGA: 'نيجيري', KEN: 'كيني', GBR: 'بريطاني', USA: 'أمريكي',
}

/** The nationality as the platform writes it, for an ISO 3166 alpha-3 code. */
export const nationalityOf = (iso3: string): string | undefined => NATIONALITY_BY_ISO3[iso3]

/** The ISO 3166 alpha-3 code for a nationality as the platform writes it, ignoring diacritics. */
export function iso3For(nationality: string): string | null {
  const bare = (x: string) => x.replace(/[\u064B-\u0652\u0670]/g, '').trim()
  const want = bare(nationality)
  for (const [code, name] of Object.entries(NATIONALITY_BY_ISO3)) if (bare(name) === want) return code
  return null
}

const TO_DIGIT: Record<string, string> = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', B: '8', G: '6' }
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G' }
const digits = (s: string) => s.replace(/[A-Z]/g, (c) => TO_DIGIT[c] ?? c)
const letters = (s: string) => s.replace(/\d/g, (c) => TO_LETTER[c] ?? c)

/** ICAO check digit: weights 7, 3, 1; digits as themselves, A–Z as 10–35, < as 0. */
export function checkDigit(s: string): number {
  let total = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    const v = c === '<' ? 0 : c >= '0' && c <= '9' ? c.charCodeAt(0) - 48 : c.charCodeAt(0) - 55
    total += v * [7, 3, 1][i % 3]
  }
  return total % 10
}

const checks = (field: string, digit: string) => /^\d$/.test(digit) && checkDigit(field) === Number(digit)

function date(yymmdd: string, century: (yy: number) => number): DateParts | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined
  const yy = Number(yymmdd.slice(0, 2)), m = Number(yymmdd.slice(2, 4)), d = Number(yymmdd.slice(4, 6))
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined
  return { y: String(century(yy) + yy), m: String(m), d: String(d) }
}

export function readName(line1: string): string | undefined {
  // Cut at the filler; OCR often reads a long run of < as K or L.
  const raw = line1.slice(5).replace(/(<{3,}|[<KL]{5,}).*$/, '')
  const [surname, given = ''] = raw.split(/<<+/)
  const name = `${given} ${surname}`.replace(/</g, ' ').replace(/\s+/g, ' ').trim()
  return /^[A-Z ]{2,}$/.test(name) ? name : undefined
}

export function parseMrz(text: string, today: string): MrzRead | null {
  const lines = (text ?? '').toUpperCase().split(/\r?\n/)
    .map((l) => l.replace(/[\s«‹]/g, (c) => (c === '«' || c === '‹' ? '<' : '')))
    .filter((l) => l.length >= 30 && /^[A-Z0-9<]+$/.test(l) && l.includes('<'))
  const i = lines.findIndex((l, n) => n + 1 < lines.length && /^P./.test(l))
  const line1 = i >= 0 ? lines[i] : undefined
  const line2 = i >= 0 ? lines[i + 1] : lines.find((l) => /^[A-Z0-9<]{9}\w[A-Z<]{3}\w{7}[MF<]/.test(l))
  if (!line2 || line2.length < 28) return null

  const out: MrzRead = {}
  const doc = line2.slice(0, 9)
  if (checks(doc, digits(line2[9]))) out.passport_no = doc.replace(/<+$/, '')

  const iso3 = letters(line2.slice(10, 13)).replace(/</g, '')
  if (/^[A-Z]{3}$/.test(iso3)) { out.iso3 = iso3; out.nationality = NATIONALITY_BY_ISO3[iso3] }

  const thisYear = Number(today.slice(2, 4))
  const dob = digits(line2.slice(13, 19))
  if (checks(dob, digits(line2[19]))) out.birth = date(dob, (yy) => (yy > thisYear ? 1900 : 2000))

  const sex = line2[20]
  if (sex === 'M') out.gender = 'male'
  else if (sex === 'F') out.gender = 'female'

  const exp = digits(line2.slice(21, 27))
  if (checks(exp, digits(line2[27]))) out.expiry = date(exp, () => 2000)

  if (line1) { const name = readName(line1); if (name) out.name_en = name }
  return Object.keys(out).length ? out : null
}
