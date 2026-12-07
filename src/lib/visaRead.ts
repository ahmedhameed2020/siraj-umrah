/**
 * Reads a Saudi e-visa from its text (the PDF's text layer, or OCR of a photo) and compares it with the
 * pilgrim's own details. Labelled fields come first; the machine-readable strip at the bottom fills any gap
 * (passport, nationality, English name) and is kept only where its check digit agrees. Staff still confirm the result before it is saved.
 */
import { checkDigit, iso3For, readName } from './mrz'

export interface VisaRead {
  visa_no?: string
  valid_from?: string
  valid_until?: string
  passport_no?: string
  birth_date?: string
  iso3?: string
  name_en?: string
  type?: 'umrah' | 'tourism' | 'other'
  type_text?: string
}

const ISO3_BY_COUNTRY: Record<string, string> = {
  EGYPT: 'EGY', SUDAN: 'SDN', SYRIA: 'SYR', JORDAN: 'JOR', PALESTINE: 'PSE', LEBANON: 'LBN', YEMEN: 'YEM', IRAQ: 'IRQ',
  TUNISIA: 'TUN', MOROCCO: 'MAR', ALGERIA: 'DZA', LIBYA: 'LBY', QATAR: 'QAT', INDIA: 'IND', PAKISTAN: 'PAK',
  BANGLADESH: 'BGD', PHILIPPINES: 'PHL', INDONESIA: 'IDN', 'SRI LANKA': 'LKA', NEPAL: 'NPL', SOMALIA: 'SOM', ETHIOPIA: 'ETH',
}

const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
const isoDate = (dmy: string) => { const [d, m, y] = dmy.split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` }
const DATE = String.raw`(\d{1,2}/\d{1,2}/\d{4})`
/** The first value after a label, on its line or the next, skipping only a short run of non-value text. */
const after = (text: string, label: string, value: string) => text.match(new RegExp(`${label}[^\\dA-Z]{0,80}?${value}`, 'i'))?.[1]

function fromStrip(text: string): Partial<VisaRead> {
  const lines = text.toUpperCase().split(/\r?\n/).map((l) => l.replace(/\s/g, '')).filter((l) => /^[A-Z0-9<]{40,46}$/.test(l) && l.includes('<'))
  const ok = (field: string, digit: string) => /^\d$/.test(digit) && checkDigit(field) === Number(digit)
  const i = lines.findIndex((l) => ok(l.slice(0, 9), l[9]) && /^[A-Z<]{3}$/.test(l.slice(10, 13)))
  if (i < 0) return {}
  const l2 = lines[i], out: Partial<VisaRead> = { passport_no: l2.slice(0, 9).replace(/<+$/, ''), iso3: l2.slice(10, 13).replace(/</g, '') }
  // Dates are not taken from the strip: on Saudi visas they do not follow the passport layout.
  if (i > 0) { const name = readName(lines[i - 1]); if (name) out.name_en = name }
  return out
}

export function parseVisaText(raw: string): VisaRead {
  const text = latinDigits(raw ?? '')
  const strip = fromStrip(text)
  const out: VisaRead = {}
  const visaNo = after(text, String.raw`(?<!Residence\s*/\s*)Visa\s*No\b\.?`, String.raw`(\d{8,12})\b`)
  if (visaNo) out.visa_no = visaNo
  const from = after(text, String.raw`Date\s*of\s*Issue`, DATE); if (from) out.valid_from = isoDate(from)
  const until = after(text, String.raw`Valid\s*until`, DATE)
  if (until) out.valid_until = isoDate(until)
  const passport = text.match(/Passport\s*No\.?[^\dA-Z]{0,80}?([A-Z]{0,2}\d{6,10})\b/i)?.[1]
  if (passport || strip.passport_no) out.passport_no = (passport ?? strip.passport_no)!.toUpperCase()
  const birth = after(text, String.raw`Birth\s*Date`, DATE)
  if (birth) out.birth_date = isoDate(birth)
  const country = text.match(/Nationality\s+([A-Za-z][A-Za-z ]*?)\s*[‐–-]/)?.[1]?.trim().toUpperCase()
  const iso3 = strip.iso3 ?? (country ? ISO3_BY_COUNTRY[country] : undefined); if (iso3) out.iso3 = iso3
  if (strip.name_en) out.name_en = strip.name_en
  const kind = text.match(/Type\s*Of\s*Visa\s+([A-Za-z][A-Za-z ]*?)\s*(?:[‐–-]|$)/im)?.[1]?.trim()
  if (kind) { out.type_text = kind; out.type = /umrah/i.test(kind) ? 'umrah' : /touris/i.test(kind) ? 'tourism' : 'other' }
  return out
}

export interface VisaPoints { name_ok: boolean | null; passport_ok: boolean | null; nationality_ok: boolean | null; birth_ok: boolean | null; umrah_ok: boolean | null }

const words = (s: string) => s.toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ')

/** Each point: true when the visa agrees, false when it differs, null when the visa did not show it. A tourist visa allows umrah. */
export function matchVisa(v: VisaRead, p: { name_en: string; passport_no: string; nationality: string; birth_date: string }): VisaPoints {
  const has = (x: unknown) => x !== undefined && x !== ''
  return {
    name_ok: has(v.name_en) ? words(v.name_en!) === words(p.name_en) : null,
    passport_ok: has(v.passport_no) ? v.passport_no!.toUpperCase() === p.passport_no.trim().toUpperCase() : null,
    nationality_ok: has(v.iso3) ? v.iso3 === iso3For(p.nationality) : null,
    birth_ok: has(v.birth_date) ? v.birth_date === p.birth_date.slice(0, 10) : null,
    umrah_ok: has(v.type) ? v.type === 'umrah' || v.type === 'tourism' : null,
  }
}

/** A PDF page's text items put back into lines: top to bottom, then left to right, as the page shows them. */
export function linesFromItems(items: { str: string; transform: number[] }[]): string {
  const rows: { y: number; parts: { x: number; s: string }[] }[] = []
  for (const it of items) {
    if (!it.str?.trim()) continue
    const y = it.transform[5], x = it.transform[4]
    const row = rows.find((r) => Math.abs(r.y - y) < 3)
    if (row) row.parts.push({ x, s: it.str }); else rows.push({ y, parts: [{ x, s: it.str }] })
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')).join('\n')
}
