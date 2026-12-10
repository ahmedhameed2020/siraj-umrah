-- ADR-013: automatic countdown reminders. One row per booking and reminder, so no one gets the same reminder twice.
CREATE TABLE auto_reminders (
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  kind TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (booking_id, kind)
);
