-- Pilgrims' own words after the trip. One per booking. Published only with the pilgrim's consent and the admin's say,
-- and gone the moment the pilgrim withdraws consent.
CREATE TABLE pilgrim_quotes (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
  trip_id TEXT NOT NULL REFERENCES trips(id),
  first_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL CHECK (length(trim(text)) BETWEEN 1 AND 280),
  consent INTEGER NOT NULL DEFAULT 0 CHECK (consent IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'published', 'hidden')),
  published_at TEXT,
  published_by TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX pilgrim_quotes_public ON pilgrim_quotes (status, consent, published_at);
