-- Staged public facts only. No automatic catalog or watch writes.
CREATE TABLE IF NOT EXISTS workspace_discovery_review (
  revision TEXT PRIMARY KEY CHECK(length(revision)=64),
  local_day TEXT NOT NULL,
  task_key TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('NEW','CHANGE','PAUSE','CONFLICT')),
  confidence TEXT NOT NULL CHECK(confidence IN ('DIRECT','REVIEW_REQUIRED')),
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%' AND length(source_url)<=2048),
  permission_ref TEXT NOT NULL CHECK(length(permission_ref) BETWEEN 1 AND 120),
  observed_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK(expires_at>observed_at),
  facts_json TEXT NOT NULL CHECK(length(facts_json) BETWEEN 2 AND 8192),
  decision TEXT NOT NULL DEFAULT 'PENDING' CHECK(decision IN ('PENDING','ACCEPTED','REJECTED')),
  review_ref TEXT,
  CHECK((decision='PENDING' AND review_ref IS NULL) OR
        (decision<>'PENDING' AND review_ref IS NOT NULL AND length(trim(review_ref)) BETWEEN 1 AND 200))
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_review_pending ON workspace_discovery_review(decision,expires_at,observed_at);
