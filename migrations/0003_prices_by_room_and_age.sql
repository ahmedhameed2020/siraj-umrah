-- Prices vary by trip, room type and child age. Each trip lists the rooms it offers with their prices,
-- and optional child age bands. bookings is rebuilt to allow more room types and to count seats itself.
PRAGMA defer_foreign_keys = on;

CREATE TABLE trip_prices (
  trip_id TEXT NOT NULL REFERENCES trips(id),
  room_type TEXT NOT NULL CHECK (room_type IN ('double', 'triple', 'quad', 'quint')),
  price_no_visa INTEGER NOT NULL CHECK (price_no_visa > 0),
  price_with_visa INTEGER NOT NULL CHECK (price_with_visa > 0),
  PRIMARY KEY (trip_id, room_type)
);

-- A child younger than under_age (in full years on the departure date) pays the band's price.
CREATE TABLE trip_child_bands (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  label TEXT NOT NULL,
  under_age INTEGER NOT NULL CHECK (under_age BETWEEN 1 AND 17),
  price_no_visa INTEGER NOT NULL CHECK (price_no_visa >= 0),
  price_with_visa INTEGER NOT NULL CHECK (price_with_visa >= 0),
  takes_seat INTEGER NOT NULL DEFAULT 1,
  UNIQUE (trip_id, under_age)
);

INSERT INTO trip_prices (trip_id, room_type, price_no_visa, price_with_visa)
SELECT id, 'quad', price_no_visa, price_with_visa FROM trips;

CREATE TABLE bookings_new (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  service TEXT NOT NULL CHECK (service IN ('trip', 'trip_visa', 'visa_only')),
  room_type TEXT CHECK (room_type IN ('double', 'triple', 'quad', 'quint')),
  people_count INTEGER NOT NULL CHECK (people_count >= 1),
  seats INTEGER NOT NULL DEFAULT 0 CHECK (seats >= 0),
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
INSERT INTO bookings_new (id, number, trip_id, service, room_type, people_count, seats, amount, pay_method, status,
                          hold_until, code_hash, code_salt, failed_logins, locked_until, created_at)
SELECT id, number, trip_id, service, room_type, people_count,
       CASE WHEN service = 'visa_only' THEN 0 ELSE people_count END,
       amount, pay_method, status, hold_until, code_hash, code_salt, failed_logins, locked_until, created_at
FROM bookings;
DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;
CREATE INDEX bookings_trip_status ON bookings (trip_id, status);

ALTER TABLE pilgrims ADD COLUMN price INTEGER;
ALTER TABLE pilgrims ADD COLUMN takes_seat INTEGER NOT NULL DEFAULT 1;
