-- ADR-012: when this booking's portal last opened as an installed app (standalone), so staff can see who has the app.
ALTER TABLE bookings ADD COLUMN app_seen_at TEXT;
