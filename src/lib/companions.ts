import type { Db, SqlStatement } from './db'
import type { BucketLike } from './env'
import { capacity, passportOk, quote, type RoomType, type Service } from './rules'
import { SEAT_HOLDING, getPriceTable, getTrip, qatarDate } from './trips'
import { cleanPerson, personErrors, type PersonInput } from './validation'

const OPEN = `('pending', 'review')`
type Fail<E extends string> = { ok: false; error: E }
export type AddCompanion = { ok: true; pilgrimId: string; price: number | null } | Fail<'not_found' | 'not_open' | 'duplicate_passport' | 'trip_full'> | { ok: false; error: 'invalid'; fields: Record<string, string> }

const log = (staffId: string, action: string, bookingId: string, detail: unknown, guard: string, guardParams: unknown[]): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, ?, 'booking', ?, ? WHERE ${guard}`,
  params: [crypto.randomUUID(), staffId, action, bookingId, JSON.stringify(detail), ...guardParams],
})

/** Adds a companion to a booking that is still open: priced like at registration, one more seat, the total raised by their price. */
export async function addCompanion(db: Db, bookingId: string, input: PersonInput, staffId: string, now: Date): Promise<AddCompanion> {
  const booking = await db.first<{ trip_id: string; service: Service; room_type: RoomType | null; status: string; amount: number | null }>('SELECT trip_id, service, room_type, status, amount FROM bookings WHERE id = ?', bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (!['pending', 'review', 'paid'].includes(booking.status)) return { ok: false, error: 'not_open' }
  const trip = (await getTrip(db, booking.trip_id))!
  const p = cleanPerson(input)
  const fields = personErrors(p, false, qatarDate(now))
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields }

  const priced = quote(await getPriceTable(db, trip.id), booking.service, booking.room_type ?? undefined, [p.birth_date], trip.depart_date)
  const one = priced?.people[0] ?? { price: null, takesSeat: booking.service !== 'visa_only' }
  const seat = one.takesSeat && booking.service !== 'visa_only' ? 1 : 0
  const id = crypto.randomUUID()
  const duplicate = `SELECT 1 FROM pilgrims q JOIN bookings c ON c.id = q.booking_id WHERE c.trip_id = ? AND c.status NOT IN ('expired', 'cancelled') AND q.passport_no = ?`
  const added = `EXISTS (SELECT 1 FROM pilgrims WHERE id = ?)`
  const results = await db.batch([
    // One conditional insert: only while the booking is open, a seat remains and the passport is new to the trip.
    { sql: `INSERT INTO pilgrims (id, booking_id, is_lead, relation, name_ar, name_en, nationality, gender, birth_date, qid, passport_no, passport_expiry, phone, has_whatsapp,
                                  emergency_name, emergency_phone, needs_assistance, passport_warning, price, takes_seat, resident)
            SELECT ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ('pending', 'review', 'paid'))
              AND (SELECT COALESCE(SUM(seats), 0) FROM bookings WHERE trip_id = ? AND status IN ${SEAT_HOLDING}) + ? <= ?
              AND NOT EXISTS (${duplicate})`,
      params: [id, bookingId, p.relation ?? null, p.name_ar, p.name_en, p.nationality, p.gender, p.birth_date, p.qid ?? null, p.passport_no, p.passport_expiry,
        p.phone ?? null, p.has_whatsapp === false ? 0 : 1, p.emergency_name ?? null, p.emergency_phone ?? null, p.needs_assistance ? 1 : 0,
        passportOk(p.passport_expiry, trip.depart_date) ? 0 : 1, one.price, seat, p.resident === false || !p.qid ? 0 : 1,
        bookingId, trip.id, seat, capacity(trip), trip.id, p.passport_no] },
    { sql: `UPDATE bookings SET people_count = people_count + 1, seats = seats + ?, amount = CASE WHEN amount IS NULL OR ? IS NULL THEN amount ELSE amount + ? END,
                   -- A paid booking owes the newcomer's share; it waits for that payment without a deadline.
                   status = CASE WHEN status = 'paid' AND COALESCE(?, 0) > 0 THEN 'pending' ELSE status END
            WHERE id = ? AND ${added}`,
      params: [seat, one.price, one.price, one.price, bookingId, id] },
    log(staffId, 'booking.companion_added', bookingId, { name: p.name_ar, price: one.price }, added, [id]),
  ])
  if (results[0].changes === 1) return { ok: true, pilgrimId: id, price: one.price }
  return { ok: false, error: (await db.first(duplicate, trip.id, p.passport_no)) ? 'duplicate_passport' : 'trip_full' }
}

/**
 * Takes a companion off an open booking: their seat is freed, the total drops by their price, and their uploaded documents are deleted.
 * Refused for the booking's owner, and when more has already been paid than the booking would then cost.
 */
export async function removeCompanion(db: Db, bucket: BucketLike, pilgrimId: string, staffId: string, reason: string): Promise<{ ok: true } | Fail<'not_found' | 'lead' | 'not_open' | 'invalid' | 'paid_more' | 'has_originals'>> {
  const p = await db.first<{ booking_id: string; is_lead: number; name_ar: string; price: number | null; takes_seat: number; status: string; amount: number | null; paid: number }>(
    `SELECT p.booking_id, p.is_lead, p.name_ar, p.price, p.takes_seat, b.status, b.amount,
            (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS paid
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id WHERE p.id = ?`, pilgrimId)
  if (!p) return { ok: false, error: 'not_found' }
  if (p.is_lead) return { ok: false, error: 'lead' }
  if (p.status !== 'pending' && p.status !== 'review') return { ok: false, error: 'not_open' }
  const note = (reason ?? '').trim()
  if (!note) return { ok: false, error: 'invalid' }
  const price = p.price ?? 0
  if (p.amount != null && p.paid > p.amount - price) return { ok: false, error: 'paid_more' }
  // Their passport may still be in the office drawer: hand it back first.
  if (await db.first('SELECT 1 AS one FROM originals WHERE pilgrim_id = ? AND returned_at IS NULL', pilgrimId)) return { ok: false, error: 'has_originals' }

  const keys = await db.all<{ r2_key: string }>('SELECT r2_key FROM documents WHERE pilgrim_id = ?', pilgrimId)
  const open = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${OPEN})`
  const results = await db.batch([
    log(staffId, 'booking.companion_removed', p.booking_id, { name: p.name_ar, note }, open, [p.booking_id]),
    { sql: `DELETE FROM boarding WHERE pilgrim_id = ? AND ${open}`, params: [pilgrimId, p.booking_id] },
    { sql: `DELETE FROM documents WHERE pilgrim_id = ? AND ${open}`, params: [pilgrimId, p.booking_id] },
    { sql: `DELETE FROM originals WHERE pilgrim_id = ? AND returned_at IS NOT NULL AND ${open}`, params: [pilgrimId, p.booking_id] },
    { sql: `DELETE FROM pilgrim_visa_details WHERE pilgrim_id = ? AND ${open}`, params: [pilgrimId, p.booking_id] },
    { sql: `DELETE FROM pilgrims WHERE id = ? AND is_lead = 0 AND ${open}`, params: [pilgrimId, p.booking_id] },
    { sql: `UPDATE bookings SET people_count = people_count - 1, seats = seats - ?, amount = CASE WHEN amount IS NULL THEN NULL ELSE amount - ? END
            WHERE id = ? AND status IN ${OPEN} AND NOT EXISTS (SELECT 1 FROM pilgrims WHERE id = ?)`,
      params: [p.takes_seat, price, p.booking_id, pilgrimId] },
  ])
  if (results[5].changes !== 1) return { ok: false, error: 'not_open' }
  // The files stay in storage, so restoring the database to before this removal still finds them.
  // They are logged for the retention clean-up instead (docs/visa-centre/backup.md).
  if (keys.length) await db.batch(keys.map(({ r2_key }) => ({ sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'file.retired', ?, ?, ?)`, params: [crypto.randomUUID(), staffId, 'pilgrim', pilgrimId, JSON.stringify({ key: r2_key })] })))
  void bucket
  return { ok: true }
}
