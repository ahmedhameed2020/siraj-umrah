import { LOCK_MINUTES, MAX_FAILED_LOGINS, verifySecret } from './auth'
import type { BookingStatus } from './admin'
import type { Db } from './db'
import { visaNeed } from './visa'
import { requiredKinds, type DocumentKind, type DocumentStatus } from './documents'
import { normalizeDigits, type RoomType, type Service } from './rules'

const MAX_CANDIDATES = 5

/**
 * Signs a pilgrim in with the Qatari ID or passport number of anyone on the booking, plus the booking's access code.
 * An unknown number and a wrong code get the same answer, and repeated wrong codes lock the booking for a while.
 */
export async function pilgrimLogin(db: Db, idNumber: string, code: string, now: Date): Promise<{ ok: true; bookingId: string } | { ok: false; error: 'wrong' | 'locked' }> {
  const id = normalizeDigits(idNumber ?? '').toUpperCase()
  const secret = normalizeDigits(code ?? '').replace(/\D/g, '')
  if (!id) return { ok: false, error: 'wrong' }
  const candidates = await db.all<{ id: string; code_hash: string; code_salt: string; failed_logins: number; locked_until: string | null }>(
    `SELECT DISTINCT b.id, b.code_hash, b.code_salt, b.failed_logins, b.locked_until, b.created_at FROM bookings b
     JOIN pilgrims p ON p.booking_id = b.id WHERE p.qid = ? OR p.passport_no = ? ORDER BY b.created_at DESC LIMIT ?`, id, id, MAX_CANDIDATES)
  if (!candidates.length) return { ok: false, error: 'wrong' }
  const open = candidates.filter((c) => !(c.locked_until && c.locked_until > now.toISOString()))
  if (!open.length) return { ok: false, error: 'locked' }

  for (const candidate of open) {
    if (await verifySecret(secret, candidate.code_hash, candidate.code_salt)) {
      if (candidate.failed_logins) await db.run('UPDATE bookings SET failed_logins = 0, locked_until = NULL WHERE id = ?', candidate.id)
      return { ok: true, bookingId: candidate.id }
    }
  }
  let stillOpen = 0
  for (const candidate of open) {
    const failed = candidate.failed_logins + 1
    const lock = failed >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null
    if (!lock) stillOpen++
    await db.run('UPDATE bookings SET failed_logins = ?, locked_until = ? WHERE id = ?', lock ? 0 : failed, lock, candidate.id)
  }
  return { ok: false, error: stillOpen ? 'wrong' : 'locked' }
}

export interface Portal {
  id: string; number: string; service: Service; status: BookingStatus; room_type: RoomType | null
  amount: number | null; paid: number; remaining: number | null; hold_until: string | null
  trip: { name: string; depart_date: string; return_date: string }
  pilgrims: { id: string; name_ar: string; resident: boolean; ownVisa: boolean; documents: Partial<Record<DocumentKind, { status: DocumentStatus; note: string | null } | null>> }[]
}

/** What a pilgrim sees about their booking. Names and statuses only: no ID or passport numbers, no document images. */
export async function getPortal(db: Db, bookingId: string): Promise<Portal | null> {
  const b = await db.first<Omit<Portal, 'trip' | 'pilgrims' | 'remaining'> & { name: string; depart_date: string; return_date: string }>(
    `SELECT b.id, b.number, b.service, b.status, b.room_type, b.amount, b.hold_until,
            (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid,
            t.name, t.depart_date, t.return_date
     FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`, bookingId)
  if (!b) return null
  const [people, docs] = await Promise.all([
    db.all<{ id: string; name_ar: string; resident: number; nationality: string }>('SELECT id, name_ar, resident, nationality FROM pilgrims WHERE booking_id = ? ORDER BY is_lead DESC, created_at, name_ar', bookingId),
    db.all<{ pilgrim_id: string; kind: DocumentKind; status: DocumentStatus; note: string | null }>(
      'SELECT d.pilgrim_id, d.kind, d.status, d.note FROM documents d JOIN pilgrims p ON p.id = d.pilgrim_id WHERE p.booking_id = ?', bookingId),
  ])
  const { name, depart_date, return_date, ...booking } = b
  return {
    ...booking,
    remaining: b.amount === null ? null : Math.max(0, b.amount - b.paid),
    trip: { name, depart_date, return_date },
    pilgrims: people.map((p) => ({
      id: p.id, name_ar: p.name_ar, resident: !!p.resident, ownVisa: visaNeed(b.service, p.nationality) === 'own',
      documents: Object.fromEntries(requiredKinds(!!p.resident, visaNeed(b.service, p.nationality) === 'own').map((kind) => {
        const doc = docs.find((d) => d.pilgrim_id === p.id && d.kind === kind)
        return [kind, doc ? { status: doc.status, note: doc.note } : null]
      })),
    })),
  }
}
