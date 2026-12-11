import { gapsOf, type Fillable } from './complete'
import type { BookingStatus } from './admin'
import type { Db } from './db'
import { clearAttempts, isLocked, reserveAttempt } from './lockout'
import { visaNeed, type VisaNeed } from './visa'
import { requiredKinds, type DocumentKind, type DocumentStatus } from './documents'
import { normalizeDigits, type RoomType, type Service } from './rules'

/** Enough that bookings made by someone else with this ID cannot push the pilgrim's own one out of the list. */
const MAX_CANDIDATES = 20

/** The last eight digits of a phone number, however it was typed: enough to tell numbers apart, ignoring +974, 00 and spaces. */
export function phoneKey(phone: string | null | undefined): string {
  const digits = normalizeDigits(phone ?? '').replace(/\D/g, '')
  return digits.length >= 8 ? digits.slice(-8) : ''
}

/**
 * Signs a pilgrim in with the Qatari ID or passport number of anyone on the booking, plus the mobile number of anyone
 * on it: two things every pilgrim knows by heart. A wrong number and an unknown ID get the same answer, and
 * repeated wrong numbers lock the booking for a while. A booking that is still going is preferred, and among those
 * one the office has already moved past «بانتظار الدفع», so a booking someone else made with this ID cannot jump ahead
 * of the pilgrim's real one; only then the newest.
 */
export async function pilgrimLogin(db: Db, idNumber: string, phone: string, now: Date): Promise<{ ok: true; bookingId: string } | { ok: false; error: 'wrong' | 'locked' }> {
  const id = normalizeDigits(idNumber ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const key = phoneKey(phone)
  if (!id) return { ok: false, error: 'wrong' }
  const candidates = await db.all<{ id: string }>(
    `SELECT DISTINCT b.id, b.created_at, b.status IN ('pending', 'review', 'paid') AS live, b.status IN ('review', 'paid') AS confirmed FROM bookings b
     JOIN pilgrims p ON p.booking_id = b.id WHERE p.qid = ? OR p.passport_no = ? ORDER BY live DESC, confirmed DESC, b.created_at DESC LIMIT ?`, id, id, MAX_CANDIDATES)
  if (!candidates.length) return { ok: false, error: 'wrong' }

  // Each booking counts this attempt before its phones are compared, in one statement, so parallel guesses cannot
  // share a count; a locked booking is skipped. The booking that matches has its count cleared again.
  const tried: string[] = []
  for (const candidate of candidates) {
    if (!(await reserveAttempt(db, 'bookings', candidate.id, now))) continue
    tried.push(candidate.id)
    if (!key) continue
    const phones = await db.all<{ phone: string | null }>('SELECT phone FROM pilgrims WHERE booking_id = ?', candidate.id)
    if (phones.some((p) => phoneKey(p.phone) === key)) {
      await clearAttempts(db, 'bookings', candidate.id)
      return { ok: true, bookingId: candidate.id }
    }
  }
  if (!tried.length) return { ok: false, error: 'locked' }
  for (const bookingId of tried) if (!(await isLocked(db, 'bookings', bookingId, now))) return { ok: false, error: 'wrong' }
  return { ok: false, error: 'locked' }
}

/**
 * Which traveller on a booking signed in: the one whose Qatari ID or passport number was typed (ADR-010).
 * Null when it cannot be told (then the portal treats the lead as the one holding the phone).
 */
export async function loginPilgrimId(db: Db, bookingId: string, idNumber: string): Promise<string | null> {
  const id = normalizeDigits(idNumber ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!id) return null
  const row = await db.first<{ id: string }>('SELECT id FROM pilgrims WHERE booking_id = ? AND (qid = ? OR passport_no = ?) ORDER BY is_lead DESC, created_at LIMIT 1', bookingId, id, id)
  return row?.id ?? null
}

export type PortalVisaStatus = 'none' | 'applied' | 'issued' | 'rejected'

export interface Portal {
  id: string; number: string; service: Service; status: BookingStatus; room_type: RoomType | null
  amount: number | null; paid: number; remaining: number | null; hold_until: string | null
  trip: { name: string; depart_date: string; return_date: string }
  pilgrims: { id: string; name_ar: string; resident: boolean; ownVisa: boolean; visa: VisaNeed; visa_status: PortalVisaStatus; gaps: Fillable[]; documents: Partial<Record<DocumentKind, { status: DocumentStatus; note: string | null } | null>> }[]
}

/** What a pilgrim sees about their booking. Names and statuses only: no ID or passport numbers, no document images. */
export async function getPortal(db: Db, bookingId: string): Promise<Portal | null> {
  const b = await db.first<Omit<Portal, 'trip' | 'pilgrims' | 'remaining'> & { name: string; depart_date: string; return_date: string; refunded: number }>(
    `SELECT b.id, b.number, b.service, b.status, b.room_type, b.amount, b.hold_until,
            (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid, (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS refunded,
            t.name, t.depart_date, t.return_date
     FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`, bookingId)
  if (!b) return null
  const [people, docs] = await Promise.all([
    db.all<{ id: string; name_ar: string; resident: number; nationality: string; visa_status: PortalVisaStatus } & Record<Fillable, string>>('SELECT id, name_ar, resident, nationality, visa_status, name_en, gender, birth_date, passport_no, passport_expiry FROM pilgrims WHERE booking_id = ? ORDER BY is_lead DESC, created_at, name_ar', bookingId),
    db.all<{ pilgrim_id: string; kind: DocumentKind; status: DocumentStatus; note: string | null }>(
      'SELECT d.pilgrim_id, d.kind, d.status, d.note FROM documents d JOIN pilgrims p ON p.id = d.pilgrim_id WHERE p.booking_id = ?', bookingId),
  ])
  const { name, depart_date, return_date, ...booking } = b
  return {
    ...booking,
    remaining: b.amount === null ? null : Math.max(0, b.amount - (b.paid - b.refunded)),
    trip: { name, depart_date, return_date },
    pilgrims: people.map((p) => ({
      id: p.id, name_ar: p.name_ar, resident: !!p.resident, ownVisa: visaNeed(b.service, p.nationality) === 'own',
      visa: visaNeed(b.service, p.nationality), visa_status: p.visa_status ?? 'none', gaps: gapsOf(p),
      documents: Object.fromEntries(requiredKinds(!!p.resident, visaNeed(b.service, p.nationality) === 'own').map((kind) => {
        const doc = docs.find((d) => d.pilgrim_id === p.id && d.kind === kind)
        return [kind, doc ? { status: doc.status, note: doc.note } : null]
      })),
    })),
  }
}

const DOC_WORDS: Record<DocumentKind, string> = { passport: 'صورة الجواز', residence: 'صورة الإقامة', photo: 'الصورة الشخصية', visa: 'صورة التأشيرة' }

export interface NextStepInput {
  status: BookingStatus; amount: number | null; paid: number; remaining: number | null; hold_until: string | null; depart_date: string
  /** Documents still needed, in order: an unclear one has to be sent again. */
  missing: { name: string; kind: DocumentKind; unclear: boolean }[]
}
export interface NextStep { kind: 'pay' | 'wait' | 'docs' | 'ready'; title: string }

/** The one thing the pilgrim should do now: pay, wait for the receipt check, send a document, or nothing. */
export function nextStep(b: NextStepInput): NextStep | null {
  if (b.status === 'cancelled' || b.status === 'expired') return null
  if (b.status === 'review') return { kind: 'wait', title: 'نراجع إيصالك الآن' }
  if (b.remaining != null && b.remaining > 0) {
    return { kind: 'pay', title: b.paid > 0 ? `ادفع الباقي: ${b.remaining.toLocaleString('en-US')} ريال` : `ادفع لتثبيت مقعدك: ${b.remaining.toLocaleString('en-US')} ريال` }
  }
  const redo = b.missing.find((m) => m.unclear)
  if (redo) return { kind: 'docs', title: `أعد رفع ${DOC_WORDS[redo.kind]} لـ ${redo.name}` }
  if (b.missing.length) return { kind: 'docs', title: `ارفع ${DOC_WORDS[b.missing[0].kind]} لـ ${b.missing[0].name}` }
  return { kind: 'ready', title: 'كل شيء جاهز' }
}

/** After the trip is back, the portal asks the pilgrim for an honest review on the campaign's map page. */
export function askForReview(b: { status: BookingStatus; returnDate: string; today: string; reviewUrl: string }): boolean {
  return !!b.reviewUrl && b.status !== 'cancelled' && b.status !== 'expired' && !!b.returnDate && b.today >= b.returnDate
}
