-- A colleague's account starts with a password chosen by the admin, which the colleague must replace on first sign-in.
ALTER TABLE staff ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0;
