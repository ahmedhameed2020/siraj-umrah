-- Details of each bus on a trip (who drives it, who supervises, when it leaves), and a numbered seat per rider.
CREATE TABLE buses (
  trip_id TEXT NOT NULL REFERENCES trips(id),
  no INTEGER NOT NULL CHECK (no BETWEEN 1 AND 20),
  plate TEXT NOT NULL DEFAULT '',
  driver_name TEXT NOT NULL DEFAULT '',
  driver_phone TEXT NOT NULL DEFAULT '',
  supervisor_name TEXT NOT NULL DEFAULT '',
  supervisor_phone TEXT NOT NULL DEFAULT '',
  depart_time TEXT NOT NULL DEFAULT '',
  -- Seats on this bus; empty means the trip's usual number.
  seats INTEGER CHECK (seats BETWEEN 1 AND 80),
  PRIMARY KEY (trip_id, no)
);
ALTER TABLE pilgrims ADD COLUMN seat_no INTEGER CHECK (seat_no BETWEEN 1 AND 80);
