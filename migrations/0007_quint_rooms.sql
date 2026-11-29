-- The 18 Dec trip also houses pilgrims in five-bed rooms. Same price as the four-bed room until the owner says otherwise.
INSERT OR IGNORE INTO trip_prices (trip_id, room_type, price_no_visa, price_with_visa)
SELECT trip_id, 'quint', price_no_visa, price_with_visa FROM trip_prices WHERE trip_id = 'trip-2026-12-18' AND room_type = 'quad';
