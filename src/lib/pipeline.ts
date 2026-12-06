import type { Db, SqlStatement } from './db'
import { requiredKinds, type DocumentKind, type DocumentStatus } from './documents'
import type { Service } from './rules'
import { SEAT_HOLDING, type PayTiming } from './trips'
import { visaNeed, type VisaNeed } from './visa'

export type VisaStatus = 'none' | 'applied' | 'issued' | 'rejected'
export const VISA_STATUSES: VisaStatus[] = ['none', 'applied', 'issued', 'rejected']
export const VISA_NAMES: Record<VisaStatus, string> = { none: 'لم تُقدَّم', applied: 'قُدِّمت', issued: 'صدرت', rejected: 'رُفضت' }

/** What a pilgrim is waiting on, in the order the office works: papers, visa, payment, room and bus. */
export type Stage = 'docs' | 'visa' | 'pay' | 'place' | 'ready'
export const STAGES: Stage[] = ['docs', 'visa', 'pay', 'place', 'ready']
/** The order the stages are shown in for a trip: payment sits before the visa when the trip collects first. */
export const stageOrder = (timing: PayTiming): Stage[] => (timing === 'after' ? STAGES : ['docs', 'pay', 'visa', 'place', 'ready'])
export const STAGE_NAMES: Record<Stage, string> = { docs: 'المستندات', visa: 'التأشيرة', pay: 'الدفع', place: 'التسكين', ready: 'جاهز للسفر' }

export interface ProgressRow {
  pilgrim_id: string; name_ar: string; gender: 'male' | 'female'; is_lead: number
  booking_id: string; number: string; service: Service; lead_name: string; lead_phone: string | null
  docs: 'missing' | 'review' | 'unclear' | 'done'; docs_missing: number
  /** 'na' when the booking does not include the visa. */
  visa: VisaStatus | 'na'
  paid: 'none' | 'part' | 'full'
  placed: boolean
  has_room: boolean; has_bus: boolean
  /** The bus they ride (the trip's «فوج»), when placed. */
  bus_no: number | null
  /** Whose visa they travel on, and where its image stands: missing, waiting to be matched, matched or not. */
  visa_need: VisaNeed
  visa_doc: 'na' | 'missing' | 'uploaded' | 'match' | 'mismatch'
  stage: Stage
}

interface Raw {
  pilgrim_id: string; name_ar: string; gender: 'male' | 'female'; is_lead: number; resident: number; visa_status: VisaStatus; nationality: string
  visa_check: 'match' | 'mismatch' | null
  room_id: string | null; bus_no: number | null; takes_seat: number
  booking_id: string; number: string; service: Service; status: string; paid: number; lead_name: string; lead_phone: string | null
}
export interface TripDocument { id: string; pilgrim_id: string; kind: DocumentKind; status: DocumentStatus }

export function tripDocuments(db: Db, tripId: string): Promise<TripDocument[]> {
  return db.all<TripDocument>(
    `SELECT d.id, d.pilgrim_id, d.kind, d.status FROM documents d JOIN pilgrims p ON p.id = d.pilgrim_id JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status IN ${SEAT_HOLDING}`, tripId)
}

/** Every pilgrim on the trip with what is done and what they are waiting on. Cancelled and expired bookings are left out. */
export async function tripProgress(db: Db, tripId: string, documents?: TripDocument[]): Promise<ProgressRow[]> {
  const timing = (await db.first<{ pay_timing: PayTiming }>('SELECT pay_timing FROM trips WHERE id = ?', tripId))?.pay_timing ?? 'after'
  const [rows, docs] = await Promise.all([
    db.all<Raw>(
      `SELECT p.id AS pilgrim_id, p.name_ar, p.gender, p.is_lead, p.resident, p.visa_status, p.nationality, p.room_id, p.bus_no, p.takes_seat,
              (SELECT result FROM visa_checks WHERE pilgrim_id = p.id) AS visa_check,
              b.id AS booking_id, b.number, b.service, b.status, l.name_ar AS lead_name, l.phone AS lead_phone,
              (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid
       FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
       WHERE b.trip_id = ? AND b.status IN ${SEAT_HOLDING}
       ORDER BY b.number, p.is_lead DESC, p.created_at, p.rowid`, tripId),
    documents ?? tripDocuments(db, tripId),
  ])
  const byPilgrim = new Map<string, TripDocument[]>()
  for (const d of docs) byPilgrim.set(d.pilgrim_id, [...(byPilgrim.get(d.pilgrim_id) ?? []), d])

  return rows.map((r) => {
    const mine = byPilgrim.get(r.pilgrim_id) ?? []
    const need = visaNeed(r.service, r.nationality)
    const visaImage = mine.find((d) => d.kind === 'visa')
    const visa_doc: ProgressRow['visa_doc'] = need === 'none' ? 'na' : !visaImage ? 'missing' : r.visa_check ?? 'uploaded'
    // Someone on their own visa shows it with their papers; it counts as done only once it has been matched.
    const needed = requiredKinds(!!r.resident, need === 'own')
    const docs_missing = needed.filter((k) => !mine.some((d) => d.kind === k)).length
    const have = mine.filter((d) => needed.includes(d.kind))
    const docState: ProgressRow['docs'] = have.some((d) => d.status === 'unclear') ? 'unclear' : docs_missing > 0 ? 'missing' : have.some((d) => d.status === 'uploaded') || (need === 'own' && visa_doc !== 'match') ? 'review' : 'done'
    const visa: ProgressRow['visa'] = r.service === 'trip' ? 'na' : r.visa_status
    const paid: ProgressRow['paid'] = r.status === 'paid' ? 'full' : r.paid > 0 ? 'part' : 'none'
    const placed = r.service === 'visa_only' || (!!r.room_id && (!!r.bus_no || !r.takes_seat))
    // The campaign's visa is done once issued and its image matches the pilgrim.
    const visaOpen = visa !== 'na' && (visa !== 'issued' || visa_doc !== 'match')
    // What must be paid before the visa is applied for: nothing, a deposit, or everything.
    const payFirst = visa !== 'na' && visa !== 'issued' && (timing === 'before' ? paid !== 'full' : timing === 'deposit' ? paid === 'none' : false)
    const stage: Stage = docState !== 'done' ? 'docs' : payFirst ? 'pay' : visaOpen ? 'visa' : paid !== 'full' ? 'pay' : !placed ? 'place' : 'ready'
    return {
      pilgrim_id: r.pilgrim_id, name_ar: r.name_ar, gender: r.gender, is_lead: r.is_lead, booking_id: r.booking_id, number: r.number, service: r.service,
      lead_name: r.lead_name, lead_phone: r.lead_phone, docs: docState, docs_missing, visa, paid, placed, has_room: !!r.room_id, has_bus: !!r.bus_no || !r.takes_seat, bus_no: r.bus_no, visa_need: need, visa_doc, stage,
    }
  })
}

/** The statements that set pilgrims' visa status, each logged only when it really changes. */
export function visaStatusStatements(pilgrimIds: string[], status: VisaStatus, staffId: string | null): SqlStatement[] {
  return pilgrimIds.flatMap((id) => [
    // The log line is written first, and only for a pilgrim whose status really changes.
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail)
            SELECT ?, ?, 'pilgrim.visa', 'pilgrim', id, json_object('from', visa_status, 'to', ?) FROM pilgrims WHERE id = ? AND visa_status != ?`,
      params: [crypto.randomUUID(), staffId, status, id, status] },
    { sql: 'UPDATE pilgrims SET visa_status = ? WHERE id = ? AND visa_status != ?', params: [status, id, status] },
  ])
}

/** Sets the visa status of one or many pilgrims; unknown ids are skipped. */
export async function setVisaStatus(db: Db, pilgrimIds: string[], status: VisaStatus, staffId: string): Promise<{ ok: true; changed: number } | { ok: false; error: 'invalid' }> {
  if (!VISA_STATUSES.includes(status) || pilgrimIds.length === 0 || pilgrimIds.length > 200) return { ok: false, error: 'invalid' }
  const results = await db.batch(visaStatusStatements(pilgrimIds, status, staffId))
  return { ok: true, changed: results.filter((_, i) => i % 2 === 1).reduce((n, r) => n + r.changes, 0) }
}
