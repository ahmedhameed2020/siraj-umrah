/**
 * Books a list the office already has: one booking per person, waiting for payment with no deadline
 * (the office collects in person), and whatever the list lacks saved empty to complete later.
 */
import type { Db, SqlStatement } from './db'
import type { ImportRow } from './importList'
import { readQid } from './qid'
import { bookingNumber, capacity, passportOk, quote, type Service } from './rules'
import { SEAT_HOLDING, getPriceTable, getTrip } from './trips'

export type ImportResult =
  | { ok: true; created: number; skipped: { line: number; name_ar: string; reason: string }[]; ids: { line: number; bookingId: string; pilgrimId: string }[] }
  | { ok: false; error: 'no_trip' }
  | { ok: false; error: 'trip_full'; seatsLeft: number }

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

/** The birth date to price by: the real one, or mid-year of the year the ID number gives, or an adult. */
function pricingBirth(r: ImportRow): string {
  if (r.birth_date) return r.birth_date
  const fromQid = r.qid ? readQid(r.qid) : null
  return fromQid ? `${fromQid.birthYear}-07-01` : '1980-01-01'
}

export async function importBookings(
  db: Db, input: { tripId: string; service: Service; rows: ImportRow[] }, staffId: string, now: Date,
): Promise<ImportResult> {
  const trip = await getTrip(db, input.tripId)
  if (!trip) return { ok: false, error: 'no_trip' }

  // Who is already on this trip, by passport or ID: they are skipped rather than booked twice.
  const booked = await db.all<{ passport_no: string; qid: string | null }>(
    `SELECT p.passport_no, p.qid FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status NOT IN ('expired', 'cancelled')`, trip.id)
  const taken = new Set(booked.flatMap((b) => [b.passport_no, b.qid ?? '']).filter(Boolean))
  const skipped: { line: number; name_ar: string; reason: string }[] = []
  const rows = input.rows.filter((r) => {
    if ([r.passport_no, r.qid].some((k) => k && taken.has(k))) { skipped.push({ line: r.line, name_ar: r.name_ar, reason: 'محجوز في هذه الرحلة' }); return false }
    return true
  })

  const prices = await getPriceTable(db, trip.id)
  const priced = rows.map((r) => quote(prices, input.service, undefined, [pricingBirth(r)], trip.depart_date))
  const seats = priced.reduce((n, q) => n + (q?.seats ?? 0), 0)
  const held = await db.first<{ n: number }>(`SELECT COALESCE(SUM(seats), 0) AS n FROM bookings WHERE trip_id = ? AND status IN ${SEAT_HOLDING}`, trip.id)
  const seatsLeft = capacity(trip) - (held?.n ?? 0)
  if (input.service !== 'visa_only' && seats > seatsLeft) return { ok: false, error: 'trip_full', seatsLeft }

  const prefix = bookingNumber(input.service, trip.depart_date, 0).slice(0, -3)
  const ids = rows.map((r) => ({ line: r.line, bookingId: crypto.randomUUID(), pilgrimId: crypto.randomUUID() }))
  const statements: SqlStatement[] = rows.flatMap((r, i) => {
    const q = priced[i]
    const { bookingId, pilgrimId } = ids[i]
    return [
      {
        sql: `INSERT INTO bookings (id, number, trip_id, service, room_type, people_count, seats, amount, pay_method, status, hold_until, code_hash, code_salt, seen_at)
              VALUES (?, ? || printf('%03d', (SELECT COUNT(*) + 1 FROM bookings WHERE number LIKE ? || '%')), ?, ?, NULL, 1, ?, ?, 'cash', 'pending', NULL, ?, ?, ?)`,
        params: [bookingId, prefix, prefix, trip.id, input.service, q?.seats ?? 0, q?.total ?? null, randomHex(), randomHex(), now.toISOString()],
      },
      {
        sql: `INSERT INTO pilgrims (id, booking_id, is_lead, name_ar, name_en, nationality, gender, birth_date, qid, passport_no, passport_expiry,
                                    phone, passport_warning, price, takes_seat, resident)
              VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [pilgrimId, bookingId, r.name_ar, r.name_en, r.nationality, r.gender, r.birth_date, r.qid || null, r.passport_no,
          r.passport_expiry, r.phone || null, r.passport_expiry && !passportOk(r.passport_expiry, trip.depart_date) ? 1 : 0,
          q?.people[0]?.price ?? null, q?.people[0]?.takesSeat === false ? 0 : 1, r.qid ? 1 : 0],
      },
    ]
  })
  // D1 runs each batch as one transaction; a long list goes in a few of them.
  for (let i = 0; i < statements.length; i += 80) await db.batch(statements.slice(i, i + 80))
  await db.batch([
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.imported', 'trip', ?, ?)`,
      params: [crypto.randomUUID(), staffId, trip.id, JSON.stringify({ trip: trip.id, created: rows.length, skipped: skipped.length })] },
  ])
  return { ok: true, created: rows.length, skipped, ids }
}
