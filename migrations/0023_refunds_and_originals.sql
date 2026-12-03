-- Money returned to a pilgrim (usually after a cancellation), each with its own receipt.
CREATE TABLE refunds (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'transfer')),
  note TEXT,
  staff_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX refunds_booking ON refunds (booking_id);

-- Original papers the office holds for a pilgrim (a passport for the visa, say), and when they went back.
CREATE TABLE originals (
  id TEXT PRIMARY KEY,
  pilgrim_id TEXT NOT NULL REFERENCES pilgrims(id),
  kind TEXT NOT NULL CHECK (kind IN ('passport', 'qid', 'photo', 'other')),
  detail TEXT,
  received_at TEXT NOT NULL,
  received_by TEXT REFERENCES staff(id),
  returned_at TEXT,
  returned_by TEXT REFERENCES staff(id)
);
CREATE INDEX originals_pilgrim ON originals (pilgrim_id);
