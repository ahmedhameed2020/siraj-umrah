-- Customers (CRM, phase 1): every phone the campaign knows — imported from «واصل» or Excel, or from bookings —
-- one row per number. Status (asked / past / upcoming / new) is worked out from bookings when shown, never stored.
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  phone_key TEXT NOT NULL UNIQUE,      -- last 8 digits, the same key the portal sign-in matches on
  name TEXT,
  name_manual INTEGER NOT NULL DEFAULT 0, -- staff typed the name: imports no longer change it
  label TEXT,                          -- the label carried in from «واصل»
  note TEXT,                           -- staff's own note; an import never overwrites it
  last_message_at TEXT,                -- last WhatsApp message, when the file had it
  source TEXT NOT NULL CHECK (source IN ('import', 'booking', 'manual')),
  do_not_contact INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- A trip ad sent to a list, one tap at a time.
CREATE TABLE campaigns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('all', 'asked', 'past', 'upcoming', 'new')),
  message TEXT NOT NULL,
  trip_id TEXT REFERENCES trips(id),
  created_by TEXT REFERENCES staff(id),
  closed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Who got (or was skipped for) which campaign, so nobody gets the same ad twice and sending resumes where it stopped.
CREATE TABLE contact_sends (
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  contact_id TEXT NOT NULL REFERENCES contacts(id),
  kind TEXT NOT NULL CHECK (kind IN ('sent', 'skipped')),
  staff_id TEXT REFERENCES staff(id),
  sent_on TEXT NOT NULL,               -- Qatar date, for the daily limit
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (campaign_id, contact_id)
);
CREATE INDEX contact_sends_day ON contact_sends (sent_on, kind);
CREATE INDEX contact_sends_contact ON contact_sends (contact_id);

-- The daily sending limit lives in settings as «crm_daily_cap», written when the admin first changes it (default 50).
