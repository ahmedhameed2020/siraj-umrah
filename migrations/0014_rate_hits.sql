-- Counts recent attempts per visitor so one device cannot flood the registration form. The visitor is stored as a keyed hash, never the address itself.
CREATE TABLE rate_hits (
  scope TEXT NOT NULL,
  who TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX rate_hits_lookup ON rate_hits (scope, who, at);
