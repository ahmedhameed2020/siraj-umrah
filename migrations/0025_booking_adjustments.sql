-- Changes to what a booking is worth, kept apart from money in and money out.
-- The booking's amount stays its final value; its original value is amount minus the sum of these.
-- A refund alone never changes the value; a settlement is an owner-approved adjustment, often tied to a refund.
CREATE TABLE booking_adjustments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL CHECK (amount != 0),
  kind TEXT NOT NULL CHECK (kind IN ('price', 'settlement')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  refund_id TEXT REFERENCES refunds(id),
  staff_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX booking_adjustments_booking ON booking_adjustments (booking_id);
