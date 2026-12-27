-- Lipi Studio, Cloudflare D1 (SQLite).
--   npx wrangler d1 execute lipi-studio --remote --file db/schema.sql

CREATE TABLE IF NOT EXISTS clients (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  plan       TEXT NOT NULL CHECK (plan IN ('starter', 'studio', 'agency')),
  code_hash  TEXT NOT NULL UNIQUE,      -- SHA-256 of pepper + access code; the code itself is never stored
  active     INTEGER NOT NULL DEFAULT 1, -- set to 0 when a client stops paying
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage (
  client_id     TEXT NOT NULL REFERENCES clients(id),
  month         TEXT NOT NULL,           -- 2027-01
  packs         INTEGER NOT NULL DEFAULT 0,
  calls         INTEGER NOT NULL DEFAULT 0,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (client_id, month)
);

CREATE TABLE IF NOT EXISTS packs (
  id         TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id),
  brief      TEXT NOT NULL,              -- JSON
  draft      TEXT NOT NULL,              -- JSON: English source items
  stages     TEXT NOT NULL DEFAULT '{}', -- JSON: {lang: {localised, back}}
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS packs_by_client ON packs (client_id, created_at);

CREATE TABLE IF NOT EXISTS reviews (
  pack_id    TEXT NOT NULL REFERENCES packs(id),
  item_key   TEXT NOT NULL,              -- itemId:lang
  status     TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'flagged')),
  text       TEXT,                       -- the owner's edit, if any
  updated_at TEXT NOT NULL,
  PRIMARY KEY (pack_id, item_key)
);
