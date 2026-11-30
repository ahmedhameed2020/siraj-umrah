-- The visa's own image joins the documents, and staff record how they matched it against the pilgrim's details.
CREATE TABLE documents_new (
  id TEXT PRIMARY KEY,
  pilgrim_id TEXT NOT NULL REFERENCES pilgrims(id),
  kind TEXT NOT NULL CHECK (kind IN ('passport', 'residence', 'photo', 'visa')),
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'accepted', 'unclear')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (pilgrim_id, kind)
);
INSERT INTO documents_new (id, pilgrim_id, kind, r2_key, status, note, created_at) SELECT id, pilgrim_id, kind, r2_key, status, note, created_at FROM documents;
DROP TABLE documents;
ALTER TABLE documents_new RENAME TO documents;

CREATE TABLE visa_checks (
  pilgrim_id TEXT PRIMARY KEY REFERENCES pilgrims(id),
  visa_no TEXT NOT NULL DEFAULT '',
  valid_from TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  name_ok INTEGER NOT NULL,
  passport_ok INTEGER NOT NULL,
  nationality_ok INTEGER NOT NULL,
  birth_ok INTEGER NOT NULL,
  umrah_ok INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('match', 'mismatch')),
  problems TEXT NOT NULL DEFAULT '',
  staff_id TEXT REFERENCES staff(id),
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
