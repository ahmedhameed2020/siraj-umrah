/**
 * A pilgrim booked from an imported list completes their own details from the portal, usually by
 * photographing the passport. Only empty fields are filled: what the office wrote is never changed here.
 */
import { DICTS } from '@/i18n/dict'
import { makeT, type TFunction } from '@/i18n/t'
import type { Db } from './db'
import { normalizeDigits, passportOk, toAsciiDigits } from './rules'

export const FILLABLE = ['name_en', 'nationality', 'gender', 'birth_date', 'passport_no', 'passport_expiry'] as const
export type Fillable = (typeof FILLABLE)[number]

export function gapsOf(p: Record<string, unknown>): Fillable[] {
  return FILLABLE.filter((k) => !p[k])
}

function isDate(v: string): boolean {
  const [y, m, d] = v.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** Errors in the pilgrim's language (`portal.complete.errors`); Arabic when no `t` is given. */
const AR_T = makeT('ar', DICTS.ar)

/** The cleaned value, or an error in words. */
function check(key: Fillable, raw: string, today: string, t: TFunction): { value: string } | { error: string } {
  const v = raw.trim()
  switch (key) {
    case 'name_en': { const n = v.replace(/\s+/g, ' ').toUpperCase(); return /^[A-Z][A-Z .'-]+$/.test(n) ? { value: n } : { error: t('portal.complete.errors.name_en') } }
    case 'nationality': return v.length >= 2 && v.length <= 40 ? { value: v } : { error: t('portal.complete.errors.nationality') }
    case 'gender': return v === 'male' || v === 'female' ? { value: v } : { error: t('portal.complete.errors.gender') }
    case 'passport_no': { const n = normalizeDigits(v).replace(/[\s-]/g, '').toUpperCase(); return /^[A-Z0-9]{5,12}$/.test(n) ? { value: n } : { error: t('portal.complete.errors.passport_no') } }
    case 'birth_date': { const d = toAsciiDigits(v); return isDate(d) && d <= today && d >= '1900-01-01' ? { value: d } : { error: t('portal.complete.errors.birth_date') } }
    case 'passport_expiry': { const d = toAsciiDigits(v); return !isDate(d) ? { error: t('portal.complete.errors.passport_expiry') } : d < today ? { error: t('portal.complete.errors.expired') } : { value: d } }
  }
}

export async function completePilgrim(
  db: Db, bookingId: string, pilgrimId: string, input: Partial<Record<Fillable, string>>, today: string, t: TFunction = AR_T,
): Promise<{ ok: true; filled: Fillable[]; errors?: Partial<Record<Fillable, string>> } | { ok: false; error: 'not_found' }> {
  const p = await db.first<Record<Fillable, string> & { trip_id: string; depart_date: string }>(
    `SELECT p.*, b.trip_id, t.depart_date FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id
     WHERE p.id = ? AND p.booking_id = ?`, pilgrimId, bookingId)
  if (!p) return { ok: false, error: 'not_found' }

  const set: Partial<Record<Fillable, string>> = {}
  const errors: Partial<Record<Fillable, string>> = {}
  for (const key of gapsOf(p)) {
    const raw = input[key]
    if (!raw || !String(raw).trim()) continue
    const r = check(key, String(raw), today, t)
    if ('error' in r) errors[key] = r.error
    else set[key] = r.value
  }
  if (set.passport_no) {
    const clash = await db.first(
      `SELECT 1 AS one FROM pilgrims q JOIN bookings c ON c.id = q.booking_id
       WHERE c.trip_id = ? AND c.status NOT IN ('expired', 'cancelled') AND q.passport_no = ? AND q.id != ?`, p.trip_id, set.passport_no, pilgrimId)
    if (clash) { errors.passport_no = t('portal.complete.errors.taken'); delete set.passport_no }
  }

  const filled = FILLABLE.filter((k) => k in set)
  if (filled.length) {
    const expiry = set.passport_expiry
    await db.batch([
      { sql: `UPDATE pilgrims SET ${filled.map((k) => `${k} = ?`).join(', ')}${expiry ? ', passport_warning = ?' : ''} WHERE id = ?`,
        params: [...filled.map((k) => set[k]!), ...(expiry ? [passportOk(expiry, p.depart_date) ? 0 : 1] : []), pilgrimId] },
      { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, NULL, 'pilgrim.completed', 'pilgrim', ?, ?)`,
        params: [crypto.randomUUID(), pilgrimId, JSON.stringify({ filled })] },
    ])
  }
  return Object.keys(errors).length ? { ok: true, filled, errors } : { ok: true, filled }
}
