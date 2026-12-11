-- The campaign–pilgrim contract (Dec 2026). One contract per pilgrim, built from the booking and from the
-- trip's contract details, which the owner fills once per trip (travel and lodging). No clauses: data only.
CREATE TABLE trip_contracts (
  trip_id TEXT PRIMARY KEY REFERENCES trips(id),
  details TEXT NOT NULL,               -- JSON: see ContractDetails in src/lib/contracts.ts
  staff_id TEXT REFERENCES staff(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- A pilgrim's own «أوافق على العقد», pressed in the portal; by whom on the booking, and when.
CREATE TABLE contract_accepts (
  pilgrim_id TEXT PRIMARY KEY REFERENCES pilgrims(id) ON DELETE CASCADE,
  accepted_at TEXT NOT NULL,
  by_pilgrim_id TEXT
);

