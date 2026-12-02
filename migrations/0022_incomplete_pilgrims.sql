-- Imported lists often lack gender, dates and passport details: they are saved as empty text and
-- completed later. Only gender has a CHECK that refuses '', so pilgrims is rebuilt to allow it.
PRAGMA defer_foreign_keys = on;

-- The rows wait in a plain copy while the table is made again under its own name, so every
-- document, visa check and boarding mark points at a pilgrim again before the migration commits.
CREATE TABLE pilgrims_copy AS SELECT * FROM pilgrims;
DROP TABLE pilgrims;
CREATE TABLE pilgrims (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  is_lead INTEGER NOT NULL DEFAULT 0,
  relation TEXT,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  nationality TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female', '')),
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
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  price INTEGER,
  takes_seat INTEGER NOT NULL DEFAULT 1,
  resident INTEGER NOT NULL DEFAULT 1,
  visa_status TEXT NOT NULL DEFAULT 'none' CHECK (visa_status IN ('none', 'applied', 'issued', 'rejected')),
  bus_no INTEGER,
  room_id TEXT REFERENCES rooms(id),
  madinah_room_id TEXT REFERENCES rooms(id),
  seat_no INTEGER CHECK (seat_no BETWEEN 1 AND 80)
);
INSERT INTO pilgrims (id, booking_id, is_lead, relation, name_ar, name_en, nationality, gender, birth_date, qid, passport_no,
  passport_expiry, phone, has_whatsapp, emergency_name, emergency_phone, needs_assistance, passport_warning, created_at, price,
  takes_seat, resident, visa_status, bus_no, room_id, madinah_room_id, seat_no)
SELECT id, booking_id, is_lead, relation, name_ar, name_en, nationality, gender, birth_date, qid, passport_no,
  passport_expiry, phone, has_whatsapp, emergency_name, emergency_phone, needs_assistance, passport_warning, created_at, price,
  takes_seat, resident, visa_status, bus_no, room_id, madinah_room_id, seat_no
FROM pilgrims_copy;
DROP TABLE pilgrims_copy;
CREATE INDEX pilgrims_passport ON pilgrims (passport_no);
CREATE INDEX pilgrims_qid ON pilgrims (qid);
CREATE INDEX pilgrims_booking ON pilgrims (booking_id);
CREATE INDEX pilgrims_room ON pilgrims (room_id);
CREATE INDEX pilgrims_madinah_room ON pilgrims (madinah_room_id);
