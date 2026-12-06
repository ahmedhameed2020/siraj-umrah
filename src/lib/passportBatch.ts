/**
 * Reviewing a batch of passports read on the staff member's computer. Each read becomes a row; fields
 * the strip's check digits did not confirm are marked unsure; the rows are checked for duplicates (passport
 * number with nationality, within the batch and against the trip) and for validity against the departure.
 * Saving goes through the existing list import, so the same server checks apply.
 */
import type { MrzRead } from './mrz'
import { passportOk } from './rules'

export type BatchField = 'passport_no' | 'name_en' | 'nationality' | 'gender' | 'birth_date' | 'passport_expiry'
export const BATCH_FIELDS: BatchField[] = ['passport_no', 'name_en', 'nationality', 'gender', 'birth_date', 'passport_expiry']
export interface BatchRow {
  key: string; source: string
  name_ar: string; name_en: string; passport_no: string; nationality: string; iso3: string
  gender: 'male' | 'female' | ''; birth_date: string; passport_expiry: string
  /** Fields the passport strip did not confirm: the staff member checks them against the passport. */
  uncertain: BatchField[]
  /** Why nothing was read: the file would not open, or no strip was found on it. */
  failure?: Failure
}
export type Failure = 'file' | 'no_strip'
export const FAILURE_NAMES: Record<Failure | 'partial', string> = { file: 'الملف لا يُفتح', no_strip: 'لم يُعثر على السطرين الآليين', partial: 'قراءة ناقصة' }
export type Flag = 'dup_batch' | 'dup_trip' | 'expired' | 'short' | 'unsure' | 'unreadable'
export const FLAG_NAMES: Record<Flag, string> = {
  unreadable: 'لم يُقرأ، اكتبه يدويًا', dup_batch: 'مكرر في الدفعة', dup_trip: 'محجوز في الرحلة', expired: 'الجواز منتهٍ', short: 'ينتهي قبل ستة أشهر من السفر', unsure: 'حقول غير مؤكدة',
}

const iso = (d?: { y: string; m: string; d: string }) => (d && d.y && d.m && d.d ? `${d.y}-${d.m.padStart(2, '0')}-${d.d.padStart(2, '0')}` : '')

export function fromRead(key: string, source: string, read: MrzRead | null, failure?: Failure): BatchRow {
  const row: BatchRow = {
    key, source, name_ar: '', name_en: read?.name_en ?? '', passport_no: read?.passport_no ?? '', nationality: read?.nationality ?? '', iso3: read?.iso3 ?? '',
    gender: read?.gender ?? '', birth_date: iso(read?.birth), passport_expiry: iso(read?.expiry), uncertain: [],
  }
  row.uncertain = BATCH_FIELDS.filter((f) => !row[f])
  if (!read) row.failure = failure ?? 'no_strip'
  return row
}

const dupKey = (passport: string, nationality: string) => `${passport.trim().toUpperCase()}|${nationality.replace(/[ً-ْٰ]/g, '').trim()}`

export function checkRows(rows: BatchRow[], onTrip: { passport_no: string; nationality: string }[], departDate: string, today: string): { row: BatchRow; flags: Flag[] }[] {
  const trip = new Set(onTrip.map((p) => dupKey(p.passport_no, p.nationality)))
  const seen = new Set<string>()
  return rows.map((row) => {
    const flags: Flag[] = []
    if (row.passport_no) {
      const k = dupKey(row.passport_no, row.nationality)
      if (seen.has(k)) flags.push('dup_batch')
      else if (trip.has(k)) flags.push('dup_trip')
      seen.add(k)
    }
    if (row.passport_expiry) {
      if (row.passport_expiry < today) flags.push('expired')
      else if (!passportOk(row.passport_expiry, departDate)) flags.push('short')
    }
    if (row.failure && row.uncertain.length === BATCH_FIELDS.length) flags.push('unreadable')
    else if (row.uncertain.length) flags.push('unsure')
    return { row, flags }
  })
}

/** The rows as a table with the import's own headings. An Arabic name left empty takes the English one, to complete later. */
export function toCells(rows: BatchRow[]): string[][] {
  return [
    ['الاسم', 'الاسم بالإنجليزية', 'رقم الجواز', 'الجنسية', 'الجنس', 'تاريخ الميلاد', 'انتهاء الجواز'],
    ...rows.map((r) => [r.name_ar.trim() || r.name_en, r.name_en, r.passport_no, r.nationality, r.gender === 'male' ? 'ذكر' : r.gender === 'female' ? 'أنثى' : '', r.birth_date, r.passport_expiry]),
  ]
}

/** How many rows failed and why: kinds and counts only, for the pilot report. */
export function failureCounts(rows: BatchRow[]): Record<Failure | 'partial', number> {
  const out = { file: 0, no_strip: 0, partial: 0 }
  for (const r of rows) {
    if (r.failure) out[r.failure]++
    else if (r.uncertain.length) out.partial++
  }
  return out
}
