/**
 * Reads a list of pilgrims the office already keeps (pasted from Word or Excel, or read from the template)
 * into people ready to book. Columns are found by their headers in any order. Nothing is invented: what a
 * row lacks is listed, so each booking can be saved now and completed later.
 */
import { NATIONALITIES, readQid } from './qid'
import { normalizeDigits, toAsciiDigits } from './rules'

export interface ImportRow {
  line: number
  name_ar: string; name_en: string; qid: string; passport_no: string; passport_expiry: string
  birth_date: string; gender: 'male' | 'female' | ''; nationality: string; phone: string; note: string
  /** Fields still to fill, in Arabic. */
  missing: string[]
  /** Things wrong in what was written; the bad value is dropped. */
  problems: string[]
}

type Field = 'name_ar' | 'name_en' | 'qid' | 'passport_no' | 'passport_expiry' | 'birth_date' | 'gender' | 'nationality' | 'phone' | 'note' | 'skip'

const fold = (s: string) => s.trim().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ').toLowerCase()

/** Header words, after folding, for each field. Checked in order, so the narrower names come first. */
const HEADERS: [Field, RegExp][] = [
  ['name_en', /(انجليز|english|en name|name en|latin)/],
  ['passport_expiry', /(انتهاء|صلاحي|expir)/],
  ['birth_date', /(ميلاد|birth|dob)/],
  ['passport_no', /(جواز|passport)/],
  ['qid', /(بطاق|هوي|اقام|qid|\bid\b)/],
  ['phone', /(هاتف|جوال|تليفون|تلفون|موبايل|رقم التواصل|phone|mobile)/],
  ['nationality', /(جنسي|nationality)/],
  ['gender', /(جنس|النوع|gender|sex)/],
  ['note', /(ملاحظ|note)/],
  ['skip', /^(م|#|no|n|ر|رقم|مسلسل|ت)$/],
  ['name_ar', /(اسم|name)/],
]

function fieldOf(header: string): Field | null {
  const h = fold(header)
  if (!h) return null
  for (const [field, re] of HEADERS) if (re.test(h)) return field
  return null
}

const BY_FOLDED = new Map<string, string>()
for (const n of NATIONALITIES) {
  const stem = fold(n).replace(/ي$/, '')
  BY_FOLDED.set(stem, n)
}
const ENGLISH: Record<string, string> = {
  egyptian: 'مصري', egypt: 'مصري', sudanese: 'سوداني', syrian: 'سوري', jordanian: 'أردني', palestinian: 'فلسطيني', lebanese: 'لبناني',
  yemeni: 'يمني', iraqi: 'عراقي', tunisian: 'تونسي', moroccan: 'مغربي', algerian: 'جزائري', libyan: 'ليبي', somali: 'صومالي',
  saudi: 'سعودي', qatari: 'قطري', indian: 'هندي', pakistani: 'باكستاني', bangladeshi: 'بنغلاديشي', 'sri lankan': 'سريلانكي',
  nepali: 'نيبالي', filipino: 'فلبيني', indonesian: 'إندونيسي', ethiopian: 'إثيوبي', eritrean: 'إريتري', nigerian: 'نيجيري', kenyan: 'كيني',
  british: 'بريطاني', american: 'أمريكي', turkish: 'تركي', afghan: 'أفغاني', iranian: 'إيراني',
}
const COUNTRY: Record<string, string> = { مصر: 'مصري', السودان: 'سوداني', سوريا: 'سوري', الاردن: 'أردني', فلسطين: 'فلسطيني', لبنان: 'لبناني', اليمن: 'يمني', العراق: 'عراقي', تونس: 'تونسي', المغرب: 'مغربي', الجزائر: 'جزائري', ليبيا: 'ليبي', الصومال: 'صومالي', قطر: 'قطري', الهند: 'هندي', باكستان: 'باكستاني', بنغلاديش: 'بنغلاديشي', الفلبين: 'فلبيني', اندونيسيا: 'إندونيسي', تركيا: 'تركي', اثيوبيا: 'إثيوبي' }

/** «مصرية» → مصري and female; «مصرى» → مصري and male; «مصر» → مصري, gender unknown. */
export function normalizeNationality(input: string): { nationality: string; gender: 'male' | 'female' | '' } {
  const raw = fold(input)
  if (!raw) return { nationality: '', gender: '' }
  if (ENGLISH[raw]) return { nationality: ENGLISH[raw], gender: '' }
  const country = COUNTRY[raw] ?? COUNTRY[`ال${raw}`] ?? COUNTRY[raw.replace(/^ال/, '')]
  if (country) return { nationality: country, gender: '' }
  const word = raw.replace(/^ال/, '')
  const female = /(ية|يه|ة|ه)$/.test(word)
  const stem = word.replace(/(ية|يه|ي|ة|ه)$/, '')
  const found = BY_FOLDED.get(stem)
  if (!found) return { nationality: input.trim(), gender: '' }
  return { nationality: found, gender: female ? 'female' : /ي$/.test(word) ? 'male' : '' }
}

/** Word and Excel leave direction marks and odd spaces around numbers. */
const clean = (v?: string) => (v ?? '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').trim()

export function splitPasted(text: string): string[][] {
  return text.replace(/\r/g, '').split('\n').map((line) => line.split('\t')).filter((cells) => cells.some((c) => c.trim()))
}

function isDate(v: string): boolean {
  const [y, m, d] = v.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** 2031-06-05, 05/06/2031, 5-6-2031 or an Excel day number → YYYY-MM-DD; '' when unreadable. */
function readDate(value: string): string {
  const v = toAsciiDigits(value).trim()
  if (!v) return ''
  let y: number, m: number, d: number
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v)
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  else if (/^\d{5}$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000).toISOString().slice(0, 10)
  else return ''
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return isDate(iso) ? iso : ''
}

function readPhone(value: string): string {
  const digits = normalizeDigits(value).replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 8) return `+974${digits}`
  if (digits.startsWith('00')) return `+${digits.slice(2)}`
  return digits.length >= 10 ? `+${digits}` : ''
}

function readGender(value: string): 'male' | 'female' | '' {
  const g = fold(value)
  if (/^(ذكر|male|m|رجل)$/.test(g)) return 'male'
  if (/^(انثي|female|f|امراه|امرأة)$/.test(g)) return 'female'
  return ''
}

const LABELS: [keyof ImportRow, string][] = [
  ['name_en', 'الاسم بالإنجليزية'], ['nationality', 'الجنسية'], ['gender', 'الجنس'], ['birth_date', 'تاريخ الميلاد'],
  ['passport_no', 'رقم الجواز'], ['passport_expiry', 'انتهاء الجواز'], ['phone', 'الجوال'],
]

export function readTable(cells: string[][], today: string): { rows: ImportRow[] } | { error: string } {
  const header = cells[0] ?? []
  const columns = header.map(fieldOf)
  if (!columns.includes('name_ar')) return { error: 'لم نجد عمود «الاسم» في أول صف. انسخ الجدول مع صف العناوين.' }
  // A blank header beside the named ones is usually the notes column of a Word table.
  const noteAt = columns.includes('note') ? -1 : header.findIndex((h) => !h.trim())

  const rows: ImportRow[] = []
  const seen = new Set<string>()
  cells.slice(1).forEach((line, i) => {
    const get = (f: Field) => { const at = columns.indexOf(f); return at >= 0 ? clean(line[at]) : '' }
    const name_ar = get('name_ar').replace(/\s+/g, ' ')
    if (!name_ar) return
    const problems: string[] = []
    let qid = normalizeDigits(get('qid')).replace(/\D/g, '')
    if (qid && !/^[23]\d{10}$/.test(qid)) { problems.push('رقم البطاقة غير صحيح'); qid = '' }
    let passport_no = normalizeDigits(get('passport_no')).replace(/[\s-]/g, '').toUpperCase()
    if (/^[23]\d{10}$/.test(passport_no)) { problems.push('رقم الجواز يشبه رقم بطاقة'); passport_no = '' }
    else if (passport_no && !/^[A-Z0-9]{5,12}$/.test(passport_no)) { problems.push('رقم الجواز غير صحيح'); passport_no = '' }

    const nat = normalizeNationality(get('nationality'))
    const fromQid = qid ? readQid(qid) : null
    const nationality = nat.nationality || fromQid?.nationality || ''
    const gender = readGender(get('gender')) || nat.gender
    const passport_expiry = readDate(get('passport_expiry'))
    if (passport_expiry && passport_expiry < today) problems.push('الجواز منتهي')
    const birth_date = readDate(get('birth_date'))
    const name_en = get('name_en').replace(/\s+/g, ' ').toUpperCase()

    for (const key of [passport_no, qid].filter(Boolean)) {
      if (seen.has(key)) { problems.push('مكرر في القائمة'); break }
    }
    for (const key of [passport_no, qid].filter(Boolean)) seen.add(key)

    const row: ImportRow = {
      line: i + 2, name_ar, name_en: /^[A-Z][A-Z .'-]+$/.test(name_en) ? name_en : '', qid, passport_no, passport_expiry, birth_date,
      gender, nationality, phone: readPhone(get('phone')), note: get('note') || (noteAt >= 0 ? clean(line[noteAt]) : ''),
      missing: [], problems,
    }
    row.missing = LABELS.filter(([k]) => !row[k]).map(([, label]) => label)
    rows.push(row)
  })
  return { rows }
}
