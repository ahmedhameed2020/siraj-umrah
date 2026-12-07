/**
 * The extra details the Saudi e-visa form (ksavisa.sa) asks for: marital status, occupation, religion,
 * place of birth, passport issue date and type, residence expiry, address and email. Staff fill them;
 * partial details may be saved and the rest stay listed as missing.
 */
import type { Db } from './db'

export const MARITAL = { single: 'أعزب / عزباء', married: 'متزوج / متزوجة', divorced: 'مطلق / مطلقة', widowed: 'أرمل / أرملة' } as const
export const RELIGION = { muslim: 'مسلم', christian: 'مسيحي', other: 'أخرى' } as const
export const PASSPORT_TYPE = { normal: 'عادي', diplomatic: 'دبلوماسي', special: 'خاص' } as const

export interface VisaDetails {
  marital_status: string | null; occupation: string | null; religion: string | null; birth_place: string | null
  passport_issue_date: string | null; passport_type: string; residence_expiry: string | null; city: string | null
  address: string | null; postcode: string | null; po_box: string | null; email: string | null; updated_at?: string
}

export const VISA_DETAIL_NAMES: Record<string, string> = {
  marital_status: 'الحالة الاجتماعية', occupation: 'المهنة', religion: 'الديانة', birth_place: 'مكان الميلاد',
  passport_issue_date: 'تاريخ إصدار الجواز', passport_type: 'نوع الجواز', residence_expiry: 'انتهاء الإقامة', city: 'المدينة',
  address: 'العنوان في قطر', postcode: 'الرمز البريدي', po_box: 'صندوق البريد', email: 'البريد الإلكتروني',
}

// What the portal asks for. Its address box is the stay in Saudi Arabia, which comes from the trip's Makkah hotel, so a home address is optional here.
const REQUIRED = ['marital_status', 'occupation', 'religion', 'birth_place', 'passport_issue_date', 'residence_expiry', 'city', 'postcode', 'po_box', 'email'] as const
const FIELDS = ['marital_status', 'occupation', 'religion', 'birth_place', 'passport_issue_date', 'passport_type', 'residence_expiry', 'city', 'address', 'postcode', 'po_box', 'email'] as const

export function missingVisaDetails(d: VisaDetails | null): string[] {
  return REQUIRED.filter((k) => !d?.[k])
}

export async function getVisaDetails(db: Db, pilgrimId: string): Promise<VisaDetails | null> {
  return db.first<VisaDetails>(`SELECT ${FIELDS.join(', ')}, updated_at FROM pilgrim_visa_details WHERE pilgrim_id = ?`, pilgrimId)
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export async function saveVisaDetails(
  db: Db, pilgrimId: string, input: Partial<Record<(typeof FIELDS)[number], string>>, staffId: string, today: string,
): Promise<{ ok: true } | { ok: false; fields: string[] }> {
  if (!(await db.first('SELECT 1 AS one FROM pilgrims WHERE id = ?', pilgrimId))) return { ok: false, fields: ['pilgrim'] }
  const v: Record<string, string | null> = {}
  for (const k of FIELDS) { const s = (input[k] ?? '').trim().replace(/\s+/g, ' '); v[k] = s || null }
  if (v.email) v.email = v.email.toLowerCase()
  v.passport_type ??= 'normal'
  const bad: string[] = []
  if (v.marital_status && !(v.marital_status in MARITAL)) bad.push('marital_status')
  if (v.religion && !(v.religion in RELIGION)) bad.push('religion')
  if (!(v.passport_type! in PASSPORT_TYPE)) bad.push('passport_type')
  if (v.passport_issue_date && (!isDate(v.passport_issue_date) || v.passport_issue_date > today)) bad.push('passport_issue_date')
  if (v.residence_expiry && (!isDate(v.residence_expiry) || v.residence_expiry < today)) bad.push('residence_expiry')
  if (v.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(v.email)) bad.push('email')
  for (const k of ['occupation', 'birth_place', 'city', 'address', 'postcode', 'po_box'] as const) if ((v[k]?.length ?? 0) > 200) bad.push(k)
  if (bad.length) return { ok: false, fields: bad }
  await db.batch([
    {
      sql: `INSERT INTO pilgrim_visa_details (pilgrim_id, ${FIELDS.join(', ')}, staff_id, updated_at)
            VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
            ON CONFLICT (pilgrim_id) DO UPDATE SET ${FIELDS.map((k) => `${k} = excluded.${k}`).join(', ')}, staff_id = excluded.staff_id, updated_at = excluded.updated_at`,
      params: [pilgrimId, ...FIELDS.map((k) => v[k]), staffId],
    },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'pilgrim.visa_details', 'pilgrim', ?, ?)`,
      params: [crypto.randomUUID(), staffId, pilgrimId, JSON.stringify({ filled: FIELDS.filter((k) => v[k] && !(k === 'passport_type' && v[k] === 'normal')) })] },
  ])
  return { ok: true }
}
