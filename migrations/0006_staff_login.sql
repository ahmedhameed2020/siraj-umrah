-- Staff login lockout, and a place for keys the app generates for itself (never read by pages).
ALTER TABLE staff ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE staff ADD COLUMN locked_until TEXT;

CREATE TABLE app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Visitors travel on a passport only: no residence permit, often a foreign phone number.
ALTER TABLE pilgrims ADD COLUMN resident INTEGER NOT NULL DEFAULT 1;
