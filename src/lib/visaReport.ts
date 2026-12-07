import type { Db } from './db'
import type { StaffMember } from './staff'
import { APP_STATUS_NAMES, type AppStatus } from './visaApps'

const DAY = 86_400_000

/** The figures the office watches: how many went through, how many came back, how fast, and why the refusals. */
export interface VisaStats {
  submitted: number; issued: number; rejected: number; waiting: number
  /** Issued out of all decided, rounded to a whole percent; null until something is decided. */
  rate: number | null
  /** Average whole days from submission to issue, over issued visas with both dates. */
  avgDays: number | null
  reasons: { category: string; count: number }[]
}

export function visaStats(apps: { status: string; submitted_at: string | null; issued_at: string | null; error_category: string | null }[]): VisaStats {
  const went = apps.filter((a) => a.submitted_at)
  const issued = apps.filter((a) => a.status === 'issued')
  const rejected = apps.filter((a) => a.status === 'rejected')
  const waiting = apps.filter((a) => a.status === 'submitted' || a.status === 'uncertain').length
  const decided = issued.length + rejected.length
  const spans = issued.filter((a) => a.submitted_at && a.issued_at).map((a) => (Date.parse(a.issued_at!) - Date.parse(a.submitted_at!)) / DAY)
  const counts = new Map<string, number>()
  for (const a of rejected) counts.set(a.error_category ?? 'other', (counts.get(a.error_category ?? 'other') ?? 0) + 1)
  return {
    submitted: went.length, issued: issued.length, rejected: rejected.length, waiting,
    rate: decided ? Math.round((issued.length / decided) * 100) : null,
    avgDays: spans.length ? Math.round((spans.reduce((s, d) => s + d, 0) / spans.length) * 10) / 10 : null,
    reasons: [...counts].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
  }
}

export interface BatchRow { id: string; name: string; created_at: string; assignee_id: string | null; assignee_name: string | null; total: number; issued: number; rejected: number; open: number }

/** Each batch of the trip with its counts and the one staff member it is assigned to (if any). */
export function batchesOf(db: Db, tripId: string): Promise<BatchRow[]> {
  return db.all<BatchRow>(
    `SELECT vb.id, vb.name, vb.created_at,
       (SELECT a2.assigned_to FROM visa_applications a2 WHERE a2.batch_id = vb.id AND a2.assigned_to IS NOT NULL LIMIT 1) AS assignee_id,
       (SELECT s.name FROM visa_applications a3 JOIN staff s ON s.id = a3.assigned_to WHERE a3.batch_id = vb.id LIMIT 1) AS assignee_name,
       COUNT(a.id) AS total,
       SUM(a.status = 'issued') AS issued, SUM(a.status = 'rejected') AS rejected,
       SUM(a.status NOT IN ('issued', 'rejected', 'withdrawn')) AS open
     FROM visa_batches vb JOIN visa_applications a ON a.batch_id = vb.id AND a.status <> 'withdrawn'
     WHERE vb.trip_id = ? GROUP BY vb.id ORDER BY vb.created_at DESC`, tripId)
}

/** Gives a batch to one staff member (or takes it back with null). Their name then shows beside it. */
export async function assignBatch(db: Db, batchId: string, staffId: string | null, actor: StaffMember, now: Date): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'invalid' }> {
  const batch = await db.first<{ id: string; trip_id: string }>('SELECT id, trip_id FROM visa_batches WHERE id = ?', batchId)
  if (!batch) return { ok: false, error: 'not_found' }
  if (staffId && !(await db.first('SELECT id FROM staff WHERE id = ? AND active = 1', staffId))) return { ok: false, error: 'invalid' }
  await db.batch([
    { sql: `UPDATE visa_applications SET assigned_to = ?, version = version + 1 WHERE batch_id = ?`, params: [staffId, batchId] },
    {
      sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, 'visa.assign', 'visa_batch', ?, ?, ?)`,
      params: [crypto.randomUUID(), actor.id, batchId, JSON.stringify({ to: staffId }), now.toISOString()],
    },
  ])
  return { ok: true }
}

const GENDER: Record<string, string> = { male: 'ذكر', female: 'أنثى' }

/** One row per pilgrim of a batch (or of the whole trip), as the portal and the paper copy need them. */
export async function batchSheet(db: Db, tripId: string, batchId: string | null): Promise<Record<string, string | number>[]> {
  const rows = await db.all<{ name_ar: string; name_en: string; passport_no: string; passport_expiry: string; nationality: string; gender: string; birth_date: string; number: string; reference: string | null; status: AppStatus; visa_no: string | null }>(
    `SELECT p.name_ar, p.name_en, p.passport_no, p.passport_expiry, p.nationality, p.gender, p.birth_date, b.number, a.reference, a.status, a.visa_no
     FROM visa_applications a JOIN pilgrims p ON p.id = a.pilgrim_id JOIN bookings b ON b.id = a.booking_id
     WHERE a.trip_id = ? AND a.status <> 'withdrawn' ${batchId ? 'AND a.batch_id = ?' : ''}
     ORDER BY b.number, p.is_lead DESC, a.created_at, a.rowid`, ...(batchId ? [tripId, batchId] : [tripId]))
  return rows.map((r, i) => ({
    'م': i + 1, 'الاسم': r.name_ar, 'الاسم بالإنجليزية': r.name_en, 'رقم الجواز': r.passport_no, 'انتهاء الجواز': r.passport_expiry,
    'الجنسية': r.nationality, 'الجنس': GENDER[r.gender] ?? '', 'تاريخ الميلاد': r.birth_date, 'الحجز': r.number,
    'المرجع': r.reference ?? '', 'الحالة': APP_STATUS_NAMES[r.status], 'رقم التأشيرة': r.visa_no ?? '',
  }))
}
