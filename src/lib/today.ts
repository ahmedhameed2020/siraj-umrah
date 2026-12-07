import type { Db } from './db'
import type { DocumentKind } from './documents'
import { tripAlerts, type TripAlerts } from './notifications'
import { STAGES, tripDocuments, tripProgress, type Stage } from './pipeline'
import { qatarDate } from './trips'

export interface TodayTasks {
  docsToReview: { document_id: string; booking_id: string; number: string; name_ar: string; kind: DocumentKind }[]
  docsMissing: { booking_id: string; number: string; name_ar: string; missing: number; lead_phone: string | null }[]
  unpaid: { booking_id: string; number: string; lead_name: string; remaining: number; paid: number; lead_phone: string | null }[]
  expiring: TripAlerts['expiring']
  passports: TripAlerts['passports']
  /** Pilgrims whose papers are complete and whose visa has not been applied for yet. */
  visaToApply: number
  visaRejected: number
  /** Visa images uploaded and not yet matched against the pilgrim. */
  visaToMatch: number
  /** Pilgrims with everything done except a room or a bus. */
  unplaced: number
  stages: Record<Stage, number>
  /** People registered on each of the last 14 days (Qatar dates), oldest first. */
  daily: { day: string; people: number }[]
}

/** Everything on a trip that is waiting for the office to act. */
export async function todayTasks(db: Db, tripId: string, now: Date): Promise<TodayTasks> {
  const documents = await tripDocuments(db, tripId)
  const [progress, alerts, unpaid, registered] = await Promise.all([
    tripProgress(db, tripId, documents),
    tripAlerts(db, tripId, now),
    db.all<TodayTasks['unpaid'][number]>(
      `SELECT * FROM (
         SELECT b.id AS booking_id, b.number, l.name_ar AS lead_name, l.phone AS lead_phone,
                (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid,
                b.amount - ((SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id)) AS remaining
         FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
         WHERE b.trip_id = ? AND b.status IN ('pending', 'review', 'paid') AND b.amount IS NOT NULL)
       WHERE remaining > 0 ORDER BY number`, tripId),
    db.all<{ day: string; people: number }>(
      `SELECT substr(datetime(created_at, '+3 hours'), 1, 10) AS day, SUM(people_count) AS people FROM bookings
       WHERE trip_id = ? AND status NOT IN ('cancelled', 'expired') GROUP BY day`, tripId),
  ])
  const who = new Map(progress.map((p) => [p.pilgrim_id, p]))
  const perDay = new Map(registered.map((r) => [r.day, r.people]))
  const daily = Array.from({ length: 14 }, (_, i) => {
    const day = qatarDate(new Date(now.getTime() - (13 - i) * 86_400_000))
    return { day, people: perDay.get(day) ?? 0 }
  })
  const stages = Object.fromEntries(STAGES.map((s) => [s, progress.filter((p) => p.stage === s).length])) as Record<Stage, number>

  return {
    docsToReview: documents.filter((d) => d.status === 'uploaded' && who.has(d.pilgrim_id)).map((d) => {
      const p = who.get(d.pilgrim_id)!
      return { document_id: d.id, booking_id: p.booking_id, number: p.number, name_ar: p.name_ar, kind: d.kind }
    }),
    docsMissing: progress.filter((p) => p.docs_missing > 0).map((p) => ({ booking_id: p.booking_id, number: p.number, name_ar: p.name_ar, missing: p.docs_missing, lead_phone: p.lead_phone })),
    unpaid,
    expiring: alerts.expiring,
    passports: alerts.passports,
    visaToApply: progress.filter((p) => p.stage === 'visa' && p.visa === 'none').length,
    visaRejected: progress.filter((p) => p.visa === 'rejected').length,
    visaToMatch: progress.filter((p) => p.visa_doc === 'uploaded').length,
    unplaced: stages.place,
    stages,
    daily,
  }
}
