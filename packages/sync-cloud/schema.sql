-- STAR NET team sync (Cloudflare D1). The server holds only SEALED records: an id that is a keyed hash, the time, who
-- sent it, a deleted flag, and the ciphertext. The encryption key is never here.
CREATE TABLE IF NOT EXISTS space (
  one INTEGER PRIMARY KEY CHECK (one = 1),
  owner_hash TEXT NOT NULL,
  member_hash TEXT NOT NULL,
  state TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  created TEXT NOT NULL,
  opened_at TEXT,
  seed_count INTEGER
);
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  d INTEGER NOT NULL,
  iv TEXT NOT NULL,
  data TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS records_seq ON records (seq);
CREATE TABLE IF NOT EXISTS usage (
  day TEXT PRIMARY KEY,
  reads INTEGER NOT NULL,
  writes INTEGER NOT NULL,
  requests INTEGER NOT NULL
);
