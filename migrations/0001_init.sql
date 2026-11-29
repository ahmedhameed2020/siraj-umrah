CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  depart_date TEXT NOT NULL,
  return_date TEXT NOT NULL,
  register_until TEXT NOT NULL,
  buses INTEGER NOT NULL CHECK (buses >= 1),
  seats_per_bus INTEGER NOT NULL DEFAULT 49,
  hotel TEXT NOT NULL,
  price_no_visa INTEGER NOT NULL CHECK (price_no_visa > 0),
  price_with_visa INTEGER NOT NULL CHECK (price_with_visa > 0),
  visits_madinah INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'full', 'closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  service TEXT NOT NULL CHECK (service IN ('trip', 'trip_visa', 'visa_only')),
  room_type TEXT CHECK (room_type IN ('quad', 'quint')),
  people_count INTEGER NOT NULL CHECK (people_count >= 1),
  amount INTEGER,
  pay_method TEXT NOT NULL CHECK (pay_method IN ('fawran', 'cash')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'review', 'paid', 'expired', 'cancelled')),
  hold_until TEXT,
  code_hash TEXT NOT NULL,
  code_salt TEXT NOT NULL,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX bookings_trip_status ON bookings (trip_id, status);

CREATE TABLE pilgrims (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  is_lead INTEGER NOT NULL DEFAULT 0,
  relation TEXT,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  nationality TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
  birth_date TEXT NOT NULL,
  qid TEXT,
  passport_no TEXT NOT NULL,
  passport_expiry TEXT NOT NULL,
  phone TEXT,
  has_whatsapp INTEGER NOT NULL DEFAULT 1,
  emergency_name TEXT,
  emergency_phone TEXT,
  needs_assistance INTEGER NOT NULL DEFAULT 0,
  passport_warning INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX pilgrims_passport ON pilgrims (passport_no);
CREATE INDEX pilgrims_qid ON pilgrims (qid);
CREATE INDEX pilgrims_booking ON pilgrims (booking_id);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  pilgrim_id TEXT NOT NULL REFERENCES pilgrims(id),
  kind TEXT NOT NULL CHECK (kind IN ('passport', 'residence', 'photo')),
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'accepted', 'unclear')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (pilgrim_id, kind)
);

CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'booking', 'supervisor')),
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER,
  method TEXT NOT NULL CHECK (method IN ('fawran', 'cash')),
  receipt_key TEXT,
  status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'confirmed', 'rejected')),
  decided_by TEXT REFERENCES staff(id),
  decided_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX payments_booking ON payments (booking_id);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  staff_id TEXT REFERENCES staff(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
