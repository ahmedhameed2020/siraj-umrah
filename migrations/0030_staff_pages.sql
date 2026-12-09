-- Staff accounts page: a phone to hand over sign-in details on WhatsApp, and when each colleague last signed in.
ALTER TABLE staff ADD COLUMN phone TEXT;
ALTER TABLE staff ADD COLUMN last_login_at TEXT;
