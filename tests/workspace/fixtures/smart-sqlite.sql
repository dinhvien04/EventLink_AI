-- TEST FIXTURE ONLY, not a production migration or Neon parity.
-- SQLite/D1 counterpart to C's artist table and 0004 in-app schema. No external delivery tables.
CREATE TABLE IF NOT EXISTS workspace_artist_subscriptions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES workspace_sessions(id) ON DELETE CASCADE,
  artist_key TEXT NOT NULL CHECK (length(artist_key) BETWEEN 1 AND 160),
  artist_name TEXT NOT NULL CHECK (length(artist_name) BETWEEN 1 AND 200),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  notify_status INTEGER NOT NULL DEFAULT 1 CHECK (notify_status IN (0,1)),
  notify_release INTEGER NOT NULL DEFAULT 1 CHECK (notify_release IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT workspace_artist_subscriptions_owner_key UNIQUE(owner_id,artist_key),
  CONSTRAINT workspace_artist_subscriptions_preference CHECK (notify_status=1 OR notify_release=1)
);
CREATE INDEX IF NOT EXISTS workspace_artist_subscriptions_owner
  ON workspace_artist_subscriptions(owner_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS workspace_artist_subscriptions_artist
  ON workspace_artist_subscriptions(artist_key,enabled);

-- Additive smart in-app only. Apply on isolated DB first; no sender or schedule.
CREATE TABLE IF NOT EXISTS workspace_smart_notification_preferences (
 owner_id TEXT NOT NULL REFERENCES workspace_sessions(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('ARTIST_CONCERT_NEW','SALE_UPCOMING','SALE_OPEN','PRICE_CHANGED','CONCERT_RESCHEDULED','CONCERT_POSTPONED','CONCERT_CANCELLED','TICKET_SOLD_OUT','TICKET_REOPENED')),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(owner_id,kind)
);
CREATE INDEX IF NOT EXISTS workspace_smart_notification_recipients ON workspace_smart_notification_preferences(kind,enabled,owner_id);
-- Separate smart-only rows are needed for artist notices without a watch.
-- Expose one union inbox; never copy legacy notifications or enqueue external delivery.
CREATE TABLE IF NOT EXISTS workspace_smart_notifications (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES workspace_sessions(id) ON DELETE CASCADE,
 candidate_key TEXT NOT NULL CHECK(length(candidate_key)=64),
 kind TEXT NOT NULL CHECK(kind IN ('ARTIST_CONCERT_NEW','SALE_UPCOMING','SALE_OPEN','PRICE_CHANGED','CONCERT_RESCHEDULED','CONCERT_POSTPONED','CONCERT_CANCELLED','TICKET_SOLD_OUT','TICKET_REOPENED')),
 event_id TEXT NOT NULL REFERENCES workspace_events(id) ON DELETE CASCADE,
 offer_id TEXT, artist_name TEXT, title TEXT NOT NULL,
 old_value TEXT, new_value TEXT NOT NULL,
 observed_at TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT,
 evidence_json TEXT NOT NULL,
 UNIQUE(owner_id,candidate_key)
);
CREATE INDEX IF NOT EXISTS workspace_smart_notifications_owner ON workspace_smart_notifications(owner_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS workspace_smart_notifications_unread ON workspace_smart_notifications(owner_id) WHERE read_at IS NULL;
-- Non-personal trusted direct source baseline, not an inbox or a scheduler.
CREATE TABLE IF NOT EXISTS workspace_concert_notice_snapshots (
 source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id) ON DELETE CASCADE,
 occurrence_key TEXT NOT NULL,
 observed_at TEXT NOT NULL,
 current_json TEXT NOT NULL,
 previous_json TEXT,
 continuous INTEGER NOT NULL DEFAULT 1 CHECK(continuous IN(0,1)),
 PRIMARY KEY(source_id,occurrence_key)
);
-- Additive, internal in-app candidate handoff. No recipients, external sender,
-- or scheduled job is created by this migration. Apply only after 0005.
CREATE TABLE IF NOT EXISTS workspace_concert_notice_queue (
 candidate_key TEXT PRIMARY KEY CHECK(length(candidate_key)=64),
 source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id) ON DELETE CASCADE,
 source_url TEXT NOT NULL,
 property_id TEXT NOT NULL CHECK(length(property_id) BETWEEN 1 AND 80),
 observed_at TEXT NOT NULL,
 candidate_json TEXT NOT NULL CHECK(length(candidate_json) BETWEEN 2 AND 160000),
 created_at TEXT NOT NULL,
 available_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','leased','done','dead')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),
 lease_token TEXT,
 lease_until TEXT,
 last_error TEXT CHECK(last_error IN('FANOUT_RETRY','RETRY_EXHAUSTED','EXPIRED')),
 finished_at TEXT,
 CHECK(observed_at<=created_at AND expires_at>created_at),
 CHECK((status='leased' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (status<>'leased' AND lease_token IS NULL AND lease_until IS NULL)),
 CHECK((status IN('done','dead') AND finished_at IS NOT NULL)
    OR (status IN('pending','leased') AND finished_at IS NULL))
);
CREATE INDEX IF NOT EXISTS workspace_concert_notice_queue_due ON workspace_concert_notice_queue(source_id,available_at,candidate_key) WHERE status IN('pending','leased');
CREATE INDEX IF NOT EXISTS workspace_concert_notice_queue_expiry ON workspace_concert_notice_queue(expires_at,candidate_key) WHERE status IN('pending','leased');
-- Daily nationwide discovery jobs; no cron registration or source approval.
CREATE TABLE IF NOT EXISTS workspace_event_discovery_jobs (
 local_day TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('concert','culture','exhibition','sports','education','community')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','leased','done','dead')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 lease_token TEXT,
 lease_until TEXT,
 finished_at TEXT,
 saved INTEGER NOT NULL DEFAULT 0 CHECK(saved BETWEEN 0 AND 12),
 last_error TEXT CHECK(last_error IN ('RETRY','EXPIRED','EXHAUSTED','PERMISSION_MISSING','SEARCH_UNAVAILABLE','PERSISTENCE_INCOMPLETE')),
 PRIMARY KEY (local_day,category),
 CHECK((status='leased' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) OR
       (status<>'leased' AND lease_token IS NULL AND lease_until IS NULL)),
 CHECK((status IN ('done','dead') AND finished_at IS NOT NULL) OR
       (status IN ('pending','leased') AND finished_at IS NULL))
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_event_discovery_due ON workspace_event_discovery_jobs(status,available_at,local_day,category);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_events_start_category ON workspace_events(starts_at,category,id);
