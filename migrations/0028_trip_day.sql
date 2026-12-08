-- A trip's day-by-day plan, only when staff edited it; otherwise it is generated from the trip's dates.
CREATE TABLE trip_schedule (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 60),
  time TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL
);
CREATE INDEX trip_schedule_trip ON trip_schedule(trip_id, day, sort);

-- When a bus's details last changed, shown to pilgrims as «آخر تحديث».
ALTER TABLE buses ADD COLUMN updated_at TEXT;
