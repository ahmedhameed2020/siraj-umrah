-- Each pilgrim's visa progress, and rooms and buses assigned per pilgrim (a family may be split between a men's and a women's room).
ALTER TABLE pilgrims ADD COLUMN visa_status TEXT NOT NULL DEFAULT 'none' CHECK (visa_status IN ('none', 'applied', 'issued', 'rejected'));
ALTER TABLE pilgrims ADD COLUMN bus_no INTEGER;

CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('men', 'women', 'family')),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 10),
  UNIQUE (trip_id, label)
);
ALTER TABLE pilgrims ADD COLUMN room_id TEXT REFERENCES rooms(id);
CREATE INDEX pilgrims_room ON pilgrims (room_id);

-- Carry over what was typed per booking before rooms existed.
INSERT INTO rooms (id, trip_id, label, kind, capacity)
SELECT 'room-' || lower(hex(randomblob(8))), trip_id, room_no, 'family', MAX(5, MAX(people_count))
FROM bookings WHERE room_no IS NOT NULL AND room_no != '' GROUP BY trip_id, room_no;
UPDATE pilgrims SET room_id = (
  SELECT r.id FROM rooms r JOIN bookings b ON b.trip_id = r.trip_id AND b.room_no = r.label WHERE b.id = pilgrims.booking_id);
UPDATE pilgrims SET bus_no = (
  SELECT CAST(b.bus_no AS INTEGER) FROM bookings b WHERE b.id = pilgrims.booking_id AND b.bus_no GLOB '[0-9]*' AND CAST(b.bus_no AS INTEGER) BETWEEN 1 AND 20);
