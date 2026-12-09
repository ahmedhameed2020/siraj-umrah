-- The notifications centre: more kinds of notice, who read which notice, tasks handed to a colleague,
-- what each staff member wants to receive, and staff phones that receive push notices (ADR-007).
CREATE TABLE notifications_new (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('booking.created', 'document.uploaded', 'booking.expired',
    'booking.cancelled', 'document.reuploaded', 'payment.recorded', 'referral.booked', 'quote.submitted')),
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO notifications_new (id, kind, booking_id, text, created_at) SELECT id, kind, booking_id, text, created_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;
CREATE INDEX notifications_created ON notifications (created_at);

-- A notice one staff member has opened or ticked; the others still see it as new.
CREATE TABLE notification_reads (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  PRIMARY KEY (staff_id, notification_id)
);

-- A task from «يحتاج قرارك» handed to one colleague. The key names the task, e.g. 'doc:<documentId>'.
CREATE TABLE task_assignments (
  task_key TEXT PRIMARY KEY,
  assigned_to TEXT NOT NULL REFERENCES staff(id),
  assigned_by TEXT NOT NULL REFERENCES staff(id),
  note TEXT,
  at TEXT NOT NULL
);
CREATE INDEX task_assignments_to ON task_assignments (assigned_to);

-- What a staff member wants to receive (JSON), and the Qatar day their morning digest last went out.
ALTER TABLE staff ADD COLUMN notify_prefs TEXT;
ALTER TABLE staff ADD COLUMN digest_sent_on TEXT;

-- A phone subscribed by a staff member rather than a pilgrim.
ALTER TABLE push_subscriptions ADD COLUMN staff_id TEXT REFERENCES staff(id);
CREATE INDEX push_subscriptions_staff ON push_subscriptions (staff_id);
