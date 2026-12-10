-- A pilgrim's own transfer receipt, uploaded from the portal; staff check it and record the payment (ADR-010).
CREATE TABLE payment_claims (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  amount INTEGER,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'accepted', 'rejected')),
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT REFERENCES staff(id)
);
CREATE INDEX payment_claims_open ON payment_claims (status, created_at);
CREATE INDEX payment_claims_booking ON payment_claims (booking_id);
