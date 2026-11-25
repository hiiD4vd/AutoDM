-- D1 schema. Apply with: npx wrangler d1 execute ig-dm-bot --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS comments (
  comment_id     TEXT PRIMARY KEY,          -- dedupe key: one private reply per comment
  automation_id  TEXT NOT NULL,
  media_id       TEXT,
  from_id        TEXT,
  from_username  TEXT,
  comment_at     INTEGER NOT NULL,          -- ms epoch
  status         TEXT NOT NULL,             -- processing | sent | queued | failed
  public_status  TEXT,                      -- sent | failed | off
  detail         TEXT,                      -- plain-words reason for failures
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  sent_at        INTEGER                    -- set when the private reply succeeded
);
CREATE INDEX IF NOT EXISTS idx_comments_status ON comments (status, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_sent_at ON comments (sent_at);

-- v2: automations and settings live in D1 so they can be edited from /admin without a redeploy.
CREATE TABLE IF NOT EXISTS automations (
  id          TEXT PRIMARY KEY,
  data        TEXT NOT NULL,                -- JSON, validated by src/automations.js
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
-- People who messaged us or pressed a button (IGSID = Instagram-scoped ID).
CREATE TABLE IF NOT EXISTS contacts (
  igsid        TEXT PRIMARY KEY,
  username     TEXT,
  follows      INTEGER,                     -- 1/0/NULL from is_user_follow_business
  first_seen   INTEGER NOT NULL,
  last_seen    INTEGER NOT NULL,            -- last message/button from them (24h window starts here)
  email        TEXT,                        -- v3: collected by the "ask for email" step
  pending      TEXT,                        -- v3: automation id waiting for this person's email reply
  pending_at   INTEGER
);
-- Every DM sent outside the comment private reply: button taps, DM keywords, follow-gate.
CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  automation_id  TEXT,
  igsid          TEXT,
  kind           TEXT NOT NULL,             -- dm_keyword | button | follow_gate | link | click
  status         TEXT NOT NULL,             -- sent | failed | dry_run | ok
  detail         TEXT,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_created ON events (created_at);
CREATE INDEX IF NOT EXISTS idx_events_auto ON events (automation_id, kind);
CREATE INDEX IF NOT EXISTS idx_comments_auto ON comments (automation_id, status);

-- v3: daily follower count (written by the cron) for the growth number on the dashboard.
CREATE TABLE IF NOT EXISTS metrics_daily (
  day        TEXT PRIMARY KEY,               -- YYYY-MM-DD (UTC)
  followers  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_comments_from ON comments (automation_id, from_id, status);
