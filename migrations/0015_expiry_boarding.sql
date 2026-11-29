-- Staff are told when a booking's payment deadline passes and its seats are released.
CREATE TABLE notifications_new (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('booking.created', 'document.uploaded', 'booking.expired')),
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO notifications_new (id, kind, booking_id, text, created_at) SELECT id, kind, booking_id, text, created_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;
CREATE INDEX notifications_created ON notifications (created_at);

-- Who has boarded the bus, for the way there and the way back.
CREATE TABLE boarding (
  pilgrim_id TEXT NOT NULL REFERENCES pilgrims(id),
  leg TEXT NOT NULL CHECK (leg IN ('go', 'back')),
  at TEXT NOT NULL,
  staff_id TEXT REFERENCES staff(id),
  PRIMARY KEY (pilgrim_id, leg)
);
