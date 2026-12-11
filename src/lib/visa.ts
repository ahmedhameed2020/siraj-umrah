import type { Db } from './db'
import { passportOk, type Service } from './rules'

/** Gulf nationals travel to Umrah without a visa. */
export const GULF = ['قطري', 'سعودي', 'إماراتي', 'كويتي', 'بحريني', 'عماني']

/** Whose visa a pilgrim travels on: one the campaign gets, their own, or none needed. */
export type VisaNeed = 'campaign' | 'own' | 'none'
export function visaNeed(service: Service, nationality: string): VisaNeed {
  if (service !== 'trip') return 'campaign'
  // Diacritics vary with who typed it («عُماني» from the passport reader, «عماني» by hand).
  const bare = (s: string) => s.replace(/[\u064B-\u0652\u0670]/g, '').trim()
  return GULF.map(bare).includes(bare(nationality)) ? 'none' : 'own'
}

export interface VisaCheckInput {
  visa_no: string; valid_from: string; valid_until: string
  name_ok: boolean; passport_ok: boolean; nationality_ok: boolean; birth_ok: boolean; umrah_ok: boolean
}
export type VisaProblem = 'name' | 'passport' | 'nationality' | 'birth' | 'umrah' | 'dates' | 'passport_validity'
export const PROBLEM_NAMES: Record<VisaProblem, string> = {
  name: 'الاسم لا يطابق الجواز', passport: 'رقم الجواز لا يطابق', nationality: 'الجنسية لا تطابق', birth: 'تاريخ الميلاد لا يطابق',
  umrah: 'ليست تأشيرة عمرة', dates: 'مدة التأشيرة لا تغطي الرحلة', passport_validity: 'الجواز ينتهي قبل ستة أشهر من السفر',
}
export interface VisaCheckRow extends Omit<VisaCheckInput, 'name_ok' | 'passport_ok' | 'nationality_ok' | 'birth_ok' | 'umrah_ok'> {
  pilgrim_id: string; result: 'match' | 'mismatch'; problems: VisaProblem[]; checked_at: string
  name_ok: number; passport_ok: number; nationality_ok: number; birth_ok: number; umrah_ok: number
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (s: string) => { if (!DATE.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s }

/**
 * Records how staff matched a visa image against the pilgrim: the points they ticked, the visa's dates,
 * and what the system checks itself (the dates cover the trip, the passport lasts six months past departure).
 * A match accepts the image; a mismatch marks it unclear with the reasons, so the pilgrim and office see what to fix.
 */
/** `version` is the visa image's created_at as the page showed it; a newer image is refused ('changed'), see reviewDocument. */
export async function checkVisa(db: Db, pilgrimId: string, input: VisaCheckInput, staffId: string, version?: string): Promise<{ ok: true; result: 'match' | 'mismatch'; problems: VisaProblem[] } | { ok: false; error: 'not_found' | 'no_image' | 'invalid' | 'changed' }> {
  const p = await db.first<{ passport_expiry: string; depart_date: string; return_date: string }>(
    `SELECT p.passport_expiry, t.depart_date, t.return_date FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id WHERE p.id = ?`, pilgrimId)
  if (!p) return { ok: false, error: 'not_found' }
  const doc = await db.first<{ id: string; created_at: string }>(`SELECT id, created_at FROM documents WHERE pilgrim_id = ? AND kind = 'visa'`, pilgrimId)
  if (!doc) return { ok: false, error: 'no_image' }
  if (version && version !== doc.created_at) return { ok: false, error: 'changed' }
  const visaNo = String(input.visa_no ?? '').trim().slice(0, 30)
  if (!isDate(input.valid_from) || !isDate(input.valid_until) || input.valid_until < input.valid_from) return { ok: false, error: 'invalid' }

  const problems: VisaProblem[] = []
  if (!input.name_ok) problems.push('name')
  if (!input.passport_ok) problems.push('passport')
  if (!input.nationality_ok) problems.push('nationality')
  if (!input.birth_ok) problems.push('birth')
  if (!input.umrah_ok) problems.push('umrah')
  if (input.valid_from > p.depart_date || input.valid_until < p.return_date) problems.push('dates')
  if (!passportOk(p.passport_expiry, p.depart_date)) problems.push('passport_validity')
  const result = problems.length ? 'mismatch' : 'match'

  const same = { sql: `EXISTS (SELECT 1 FROM documents WHERE id = ? AND created_at = ?)`, params: [doc.id, doc.created_at] }
  // Each write lands only while the image is still the one checked: a new upload in between leaves it unmatched.
  const written = await db.batch([
    { sql: `INSERT INTO visa_checks (pilgrim_id, visa_no, valid_from, valid_until, name_ok, passport_ok, nationality_ok, birth_ok, umrah_ok, result, problems, staff_id)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${same.sql}
            ON CONFLICT (pilgrim_id) DO UPDATE SET visa_no = excluded.visa_no, valid_from = excluded.valid_from, valid_until = excluded.valid_until,
              name_ok = excluded.name_ok, passport_ok = excluded.passport_ok, nationality_ok = excluded.nationality_ok, birth_ok = excluded.birth_ok,
              umrah_ok = excluded.umrah_ok, result = excluded.result, problems = excluded.problems, staff_id = excluded.staff_id,
              checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      params: [pilgrimId, visaNo, input.valid_from, input.valid_until, +!!input.name_ok, +!!input.passport_ok, +!!input.nationality_ok, +!!input.birth_ok, +!!input.umrah_ok, result, problems.join(','), staffId, ...same.params] },
    { sql: 'UPDATE documents SET status = ?, note = ? WHERE id = ? AND created_at = ?',
      params: [result === 'match' ? 'accepted' : 'unclear', result === 'match' ? null : problems.map((x) => PROBLEM_NAMES[x]).join('، '), doc.id, doc.created_at] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'visa.checked', 'pilgrim', ?, ?)`,
      params: [crypto.randomUUID(), staffId, pilgrimId, JSON.stringify({ result, problems, visa_no: visaNo })] },
  ])
  if (written[1].changes !== 1) return { ok: false, error: 'changed' }
  return { ok: true, result, problems }
}

export async function visaChecks(db: Db, bookingId: string): Promise<VisaCheckRow[]> {
  const rows = await db.all<Omit<VisaCheckRow, 'problems'> & { problems: string }>(
    `SELECT v.* FROM visa_checks v JOIN pilgrims p ON p.id = v.pilgrim_id WHERE p.booking_id = ?`, bookingId)
  return rows.map((r) => ({ ...r, problems: (r.problems ? r.problems.split(',') : []) as VisaProblem[] }))
}
