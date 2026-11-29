-- A trip can stay in more than one hotel: in Makkah, and in Madinah when it visits. Rooms belong to a hotel,
-- and each pilgrim can have one room in Makkah and one in Madinah.
CREATE TABLE hotels (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  city TEXT NOT NULL CHECK (city IN ('makkah', 'madinah')),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (trip_id, city, name)
);
INSERT INTO hotels (id, trip_id, city, name) SELECT 'hotel-' || id || '-makkah', id, 'makkah', hotel FROM trips;

-- Room numbers repeat between hotels, so a number is unique within its hotel, not the whole trip.
-- The table is rebuilt; pilgrims let go of their room for a moment so nothing points at the old table while it is replaced.
CREATE TABLE rooms_new (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  hotel_id TEXT NOT NULL REFERENCES hotels(id),
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('men', 'women', 'family')),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 10),
  UNIQUE (hotel_id, label)
);
INSERT INTO rooms_new (id, trip_id, hotel_id, label, kind, capacity) SELECT id, trip_id, 'hotel-' || trip_id || '-makkah', label, kind, capacity FROM rooms;
CREATE TABLE room_keep (pilgrim_id TEXT PRIMARY KEY, room_id TEXT NOT NULL);
INSERT INTO room_keep (pilgrim_id, room_id) SELECT id, room_id FROM pilgrims WHERE room_id IS NOT NULL;
UPDATE pilgrims SET room_id = NULL WHERE room_id IS NOT NULL;
DROP TABLE rooms;
ALTER TABLE rooms_new RENAME TO rooms;
CREATE INDEX rooms_hotel ON rooms (hotel_id);
UPDATE pilgrims SET room_id = (SELECT room_id FROM room_keep WHERE pilgrim_id = pilgrims.id) WHERE id IN (SELECT pilgrim_id FROM room_keep);
DROP TABLE room_keep;

ALTER TABLE pilgrims ADD COLUMN madinah_room_id TEXT REFERENCES rooms(id);
CREATE INDEX pilgrims_madinah_room ON pilgrims (madinah_room_id);
