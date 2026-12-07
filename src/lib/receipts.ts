import type { Db } from './db'

export interface Receipt {
  payment_id: string; number: string; amount: number; method: 'fawran' | 'cash'; note: string | null; decided_at: string; staff_name: string | null
  booking_id: string; booking_number: string; lead_name: string; lead_phone: string | null; people_count: number; seats: number; room_type: string | null; service: string
  trip_name: string; depart_date: string; return_date: string
  total: number | null; paid_so_far: number; remaining: number | null
}

/** One confirmed payment as a receipt: numbered in the order payments were taken, with the balance after it. */
export async function receipt(db: Db, paymentId: string): Promise<Receipt | null> {
  const row = await db.first<Omit<Receipt, 'number' | 'remaining'> & { seq: number }>(
    `SELECT p.id AS payment_id, p.amount, p.method, p.note, p.decided_at, s.name AS staff_name,
            b.id AS booking_id, b.number AS booking_number, b.people_count, b.seats, b.room_type, b.service, b.amount AS total, l.name_ar AS lead_name, l.phone AS lead_phone,
            t.name AS trip_name, t.depart_date, t.return_date,
            (SELECT COUNT(*) FROM payments q WHERE q.booking_id = p.booking_id AND q.status = 'confirmed' AND (q.decided_at < p.decided_at OR (q.decided_at = p.decided_at AND q.rowid <= p.rowid))) AS seq,
            (SELECT COALESCE(SUM(q.amount), 0) FROM payments q WHERE q.booking_id = p.booking_id AND q.status = 'confirmed' AND (q.decided_at < p.decided_at OR (q.decided_at = p.decided_at AND q.rowid <= p.rowid))) AS paid_so_far
     FROM payments p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id
     JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 LEFT JOIN staff s ON s.id = p.decided_by
     WHERE p.id = ? AND p.status = 'confirmed'`, paymentId)
  if (!row) return null
  const { seq, ...rest } = row
  return { ...rest, number: `${row.booking_number}-${seq}`, remaining: row.total == null ? null : row.total - row.paid_so_far }
}
