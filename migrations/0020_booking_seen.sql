-- When staff first opened a booking: the list marks a booking "new" until then (for two days at most).
ALTER TABLE bookings ADD COLUMN seen_at TEXT;
UPDATE bookings SET seen_at = created_at;
