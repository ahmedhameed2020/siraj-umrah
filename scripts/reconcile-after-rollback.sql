-- Run once after returning from the previous code (8fb4bfd) to this release, on the same database.
-- Replace SINCE with the moment the rollback began (UTC, e.g. 2027-01-05T18:00:00.000Z). Safe to run twice.
-- Nothing is deleted; every change is logged.

-- 1. Value changes the old code made are recreated as adjustments from its own audit entries,
--    so «original = final − adjustments» holds again.
INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, staff_id, created_at)
SELECT lower(hex(randomblob(16))), a.entity_id,
       json_extract(a.detail, '$.to') - json_extract(a.detail, '$.from'), 'price',
       COALESCE(NULLIF(trim(json_extract(a.detail, '$.note')), ''), 'تعديل أثناء الرجوع للنسخة السابقة'), a.staff_id, a.created_at
FROM audit_log a
WHERE a.action = 'booking.amount' AND a.created_at >= 'SINCE'
  AND json_extract(a.detail, '$.from') IS NOT NULL AND json_extract(a.detail, '$.to') != json_extract(a.detail, '$.from')
  AND NOT EXISTS (SELECT 1 FROM booking_adjustments x WHERE x.booking_id = a.entity_id AND x.kind = 'price' AND x.created_at = a.created_at)
  AND NOT EXISTS (SELECT 1 FROM booking_adjustments x WHERE x.booking_id = a.entity_id AND x.kind = 'price'
                  AND abs(julianday(x.created_at) - julianday(a.created_at)) < 5.0 / 86400);

-- 2. A booking the old code left «paid» after a refund owes money again: back to waiting for payment, no hold.
INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail)
SELECT lower(hex(randomblob(16))), NULL, 'booking.reconciled', 'booking', b.id, json_object('status', 'paid→pending')
FROM bookings b WHERE b.status = 'paid' AND b.amount IS NOT NULL
  AND b.amount - ((SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed')
                - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id)) > 0;
UPDATE bookings SET status = 'pending', hold_until = NULL WHERE status = 'paid' AND amount IS NOT NULL
  AND amount - ((SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = bookings.id AND status = 'confirmed')
              - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = bookings.id)) > 0;
