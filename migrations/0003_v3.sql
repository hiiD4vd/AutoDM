-- Run once on databases created before v3:
--   npx wrangler d1 execute ig-dm-bot --remote --file=migrations/0003_v3.sql
ALTER TABLE contacts ADD COLUMN email TEXT;
ALTER TABLE contacts ADD COLUMN pending TEXT;
ALTER TABLE contacts ADD COLUMN pending_at INTEGER;
CREATE TABLE IF NOT EXISTS metrics_daily (day TEXT PRIMARY KEY, followers INTEGER);
CREATE INDEX IF NOT EXISTS idx_comments_from ON comments (automation_id, from_id, status);
