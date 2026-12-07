-- Details the Saudi e-visa form asks for that registration does not: kept apart from the pilgrim's core
-- record so registration and its checks stay as they are. One row per pilgrim, filled by staff.
CREATE TABLE pilgrim_visa_details (
  pilgrim_id TEXT PRIMARY KEY REFERENCES pilgrims(id) ON DELETE CASCADE,
  marital_status TEXT CHECK (marital_status IN ('single', 'married', 'divorced', 'widowed')),
  occupation TEXT,
  religion TEXT CHECK (religion IN ('muslim', 'christian', 'other')),
  birth_place TEXT,
  passport_issue_date TEXT,
  passport_type TEXT NOT NULL DEFAULT 'normal' CHECK (passport_type IN ('normal', 'diplomatic', 'special')),
  residence_expiry TEXT,
  city TEXT,
  address TEXT,
  postcode TEXT,
  po_box TEXT,
  email TEXT,
  staff_id TEXT REFERENCES staff(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
