-- The room number and bus number the office gives a booking, printed on the pilgrim cards.
ALTER TABLE bookings ADD COLUMN room_no TEXT;
ALTER TABLE bookings ADD COLUMN bus_no TEXT;
