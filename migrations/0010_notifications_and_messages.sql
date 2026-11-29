-- What happened that staff should know about, and when each staff member last looked.
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('booking.created', 'document.uploaded')),
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX notifications_created ON notifications (created_at);
ALTER TABLE staff ADD COLUMN notifications_seen_at TEXT;

-- WhatsApp message wording the campaign has changed from the built-in text.
CREATE TABLE message_templates (
  key TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  updated_by TEXT REFERENCES staff(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
