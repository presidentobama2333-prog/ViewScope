CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  secret_fingerprint TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_api_usage (
  day TEXT NOT NULL,
  api_id TEXT NOT NULL,
  used INTEGER NOT NULL CHECK (used >= 0),
  PRIMARY KEY (day, api_id)
);
ALTER TABLE hot_snapshots ADD COLUMN trigger_kind TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE hot_snapshot_items ADD COLUMN observed_title TEXT;
