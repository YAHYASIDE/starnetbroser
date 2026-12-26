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

-- 🔗 The reps' link, second version (his Dec 24 2026 decision: accurate, and without the bot). Nothing is a message: every device, session
-- and setting is ONE sealed record, replaced when it changes. `k` / `h` are keyed hashes (the record's name, its content).
-- A counter never goes back, so a deleted row never hides the next change.
CREATE TABLE IF NOT EXISTS seqs (
  name TEXT PRIMARY KEY,
  n INTEGER NOT NULL
) WITHOUT ROWID;
-- what the rep's phone holds (only his token writes it); `done_h` = the version the team handled, `note` = its sealed answer, `wait` = 1 while
-- the team has to handle it (its own small index: asking «what waits?» never reads the whole table - the free plan counts rows read)
CREATE TABLE IF NOT EXISTS rep_up (
  rep_id TEXT NOT NULL,
  k TEXT NOT NULL,
  kind TEXT NOT NULL,
  seq INTEGER NOT NULL,
  h TEXT NOT NULL,
  at TEXT NOT NULL,
  d INTEGER NOT NULL,
  data TEXT NOT NULL,
  wait INTEGER NOT NULL DEFAULT 0,
  done_h TEXT,
  done_at TEXT,
  done_by TEXT,
  note TEXT,
  PRIMARY KEY (rep_id, k)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rep_up_seq ON rep_up (seq);
CREATE INDEX IF NOT EXISTS rep_up_wait ON rep_up (seq, rep_id) WHERE wait = 1;
-- what the operator gives him (only the team writes it, only he reads it)
CREATE TABLE IF NOT EXISTS rep_down (
  rep_id TEXT NOT NULL,
  k TEXT NOT NULL,
  kind TEXT NOT NULL,
  seq INTEGER NOT NULL,
  h TEXT NOT NULL,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  d INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (rep_id, k)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rep_down_seq ON rep_down (rep_id, seq);
-- how his phone is doing: the link's version, when it was last seen, up to where it applied, and its own sealed words
CREATE TABLE IF NOT EXISTS rep_state (
  rep_id TEXT PRIMARY KEY,
  v INTEGER NOT NULL,
  phone TEXT,
  seen TEXT,
  got INTEGER NOT NULL DEFAULT 0,
  data TEXT,
  at TEXT
) WITHOUT ROWID;
-- one team phone at a time writes for the reps - and never one with an older app than the newest seen in the last 3 days (`v`)
CREATE TABLE IF NOT EXISTS lease (
  name TEXT PRIMARY KEY,
  holder TEXT NOT NULL,
  until TEXT NOT NULL,
  v INTEGER NOT NULL DEFAULT 0,
  v_at TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
-- a rep's one-time code (its hash is the id; the first phone that opens it takes it)
CREATE TABLE IF NOT EXISTS rep_pair (
  id TEXT PRIMARY KEY,
  rep_id TEXT NOT NULL,
  data TEXT NOT NULL,
  exp TEXT NOT NULL,
  phone TEXT,
  taken_at TEXT
) WITHOUT ROWID;

-- 🗂️ The small documents that used to be on Firebase (his Dec 24 2026 «نعم، الكل على Cloudflare»): the team's sessions, chat, calls,
-- warnings, alerts. `col` = t/<name> (the team's) or r/<rep id>/<name> (between the team and one rep); `t` = a short plain tag told with
-- the list of what is there (a session's fingerprint); `f` = its text fields, sealed.
CREATE TABLE IF NOT EXISTS docs (
  col TEXT NOT NULL,
  id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  created TEXT NOT NULL,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  t TEXT,
  f TEXT NOT NULL,
  PRIMARY KEY (col, id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS docs_col_seq ON docs (col, seq);
