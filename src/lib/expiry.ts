import type { Db } from './db'

/** Unpaid bookings whose payment deadline has passed: nothing confirmed against them, so their seats can go to someone else. */
const LAPSED = `status = 'pending' AND hold_until IS NOT NULL AND hold_until < ?
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = bookings.id AND p.status = 'confirmed')`

/**
 * Expires every booking past its deadline and tells staff. It runs whenever seats are counted or a staff screen opens,
 * so a lapsed hold never blocks a new registration. Returns how many bookings expired.
 */
export async function expireHolds(db: Db, now: Date): Promise<number> {
  const at = now.toISOString()
  if (!(await db.first(`SELECT 1 FROM bookings WHERE ${LAPSED} LIMIT 1`, at))) return 0
  const results = await db.batch([
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail)
            SELECT lower(hex(randomblob(16))), NULL, 'booking.expired', 'booking', id, json_object('hold_until', hold_until) FROM bookings WHERE ${LAPSED}`, params: [at] },
    { sql: `INSERT INTO notifications (id, kind, booking_id, text)
            SELECT lower(hex(randomblob(16))), 'booking.expired', id,
                   'انتهت مهلة الدفع: ' || (SELECT name_ar FROM pilgrims WHERE booking_id = bookings.id AND is_lead = 1) || ' · تحرّر ' || seats || CASE WHEN seats = 1 THEN ' مقعد' ELSE ' مقاعد' END
            FROM bookings WHERE ${LAPSED}`, params: [at] },
    { sql: `UPDATE bookings SET status = 'expired' WHERE ${LAPSED}`, params: [at] },
  ])
  return results[2].changes
}
