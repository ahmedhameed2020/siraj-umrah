-- «تُهت؟» — a pilgrim who is lost presses one button; the office and supervisors are alerted (ADR-009).
-- The position is taken only when the pilgrim presses, and cleared after the trip.
CREATE TABLE lost_alerts (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  pilgrim_id TEXT REFERENCES pilgrims(id),
  trip_id TEXT NOT NULL REFERENCES trips(id),
  bus_no INTEGER,
  lat REAL,
  lng REAL,
  accuracy REAL,
  gate TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT REFERENCES staff(id),
  note TEXT
);
CREATE INDEX lost_alerts_open ON lost_alerts (trip_id, resolved_at);
CREATE INDEX lost_alerts_booking ON lost_alerts (booking_id, created_at);
