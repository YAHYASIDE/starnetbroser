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

-- 🤝 Reps (his Dec 20 2026 decision): each rep has his own token (only its SHA-256 is kept here) that lets him put SEALED messages in
-- his own box and read nothing else. `dir`: 'up' = from the rep to the owner phones; 'down' is for the owner → rep direction (phase 2).
CREATE TABLE IF NOT EXISTS rep_tokens (
  rep_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  created TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  last_seen TEXT
);
CREATE INDEX IF NOT EXISTS rep_tokens_hash ON rep_tokens (token_hash);
CREATE TABLE IF NOT EXISTS rep_box (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  rep_id TEXT NOT NULL,
  dir TEXT NOT NULL,
  kind TEXT NOT NULL,
  at TEXT NOT NULL,
  iv TEXT NOT NULL,
  data TEXT NOT NULL,
  claimed_by TEXT,
  claimed_at TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rep_box_seq ON rep_box (seq);
-- 🔑 «sessions» rows go to EVERY team phone (his Dec 22 2026 «كل هواتف الفريق»): a phone that took one is noted here instead of
-- deleting the row, and never gets it again; the row goes 2 days after it was sent once a phone took it.
CREATE TABLE IF NOT EXISTS rep_taken (
  id TEXT NOT NULL,
  member TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (id, member)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rep_day (
  rep_id TEXT NOT NULL,
  day TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (rep_id, day)
) WITHOUT ROWID;

-- 📥 Phase 2 (his Dec 20 2026 decision): the owner → rep read-only inbox. ONE sealed snapshot per rep, replaced each time (the rep reads
-- only his own through his token; the owner phones write it with the team secret). The snapshot is encrypted with the rep's device code.
CREATE TABLE IF NOT EXISTS rep_inbox (
  rep_id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  data TEXT NOT NULL
) WITHOUT ROWID;
