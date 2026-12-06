-- Visa centre: fine-grained permissions, one record per visa application with its attempts,
-- short-lived connector tokens, and pilot measurements that hold no personal data.

-- Extra rights granted on top of a staff member's role. Admins hold every right without rows here.
CREATE TABLE staff_permissions (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  perm TEXT NOT NULL CHECK (perm IN ('visa.view', 'visa.prepare', 'visa.submit', 'visa.verify', 'visa.manage')),
  granted_by TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (staff_id, perm)
);

-- A work queue a staff member puts together: the pilgrims to apply for in one sitting.
CREATE TABLE visa_batches (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  name TEXT NOT NULL,
  created_by TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One attempt at getting a pilgrim a visa for a trip. Submitting is kept apart from issuing,
-- and issuing apart from matching the visa image (visa_checks).
CREATE TABLE visa_applications (
  id TEXT PRIMARY KEY,
  pilgrim_id TEXT NOT NULL REFERENCES pilgrims(id),
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  trip_id TEXT NOT NULL REFERENCES trips(id),
  batch_id TEXT REFERENCES visa_batches(id),
  portal TEXT NOT NULL DEFAULT 'manual',
  reference TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'submitting', 'submitted', 'uncertain', 'failed', 'issued', 'rejected', 'withdrawn')),
  lock_by TEXT REFERENCES staff(id),
  lock_until TEXT,
  submitted_at TEXT,
  issued_at TEXT,
  visa_no TEXT,
  assigned_to TEXT REFERENCES staff(id),
  error_category TEXT,
  error_note TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  -- Bumped by every change, so two people acting at once cannot both win.
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- At most one live application per pilgrim and trip; a rejected or withdrawn one leaves room for the next.
CREATE UNIQUE INDEX visa_applications_open ON visa_applications (pilgrim_id, trip_id) WHERE status NOT IN ('rejected', 'withdrawn');
CREATE INDEX visa_applications_trip ON visa_applications (trip_id, status);

-- Everything that happened to an application, in order.
CREATE TABLE visa_attempts (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES visa_applications(id),
  event TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'connector', 'system')),
  detail TEXT NOT NULL DEFAULT '{}',
  staff_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX visa_attempts_application ON visa_attempts (application_id, created_at);

-- Tokens the browser connector works with: one application, one operation, a few minutes, used once.
CREATE TABLE connector_tokens (
  jti TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  application_id TEXT NOT NULL REFERENCES visa_applications(id),
  op TEXT NOT NULL CHECK (op IN ('fill', 'result')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX connector_tokens_staff ON connector_tokens (staff_id);

-- Field-pilot measurements: kinds, counts and durations only. No names, numbers or documents.
CREATE TABLE pilot_events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  staff_id TEXT REFERENCES staff(id),
  trip_id TEXT REFERENCES trips(id),
  count INTEGER NOT NULL DEFAULT 1,
  ms INTEGER,
  label TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX pilot_events_kind ON pilot_events (kind, created_at);
