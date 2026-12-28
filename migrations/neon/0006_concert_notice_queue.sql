-- Additive, internal in-app candidate handoff. No recipients, external sender,
-- or scheduled job is created by this migration. Apply only after 0005.
CREATE TABLE IF NOT EXISTS workspace_concert_notice_queue (
 candidate_key TEXT PRIMARY KEY CHECK(length(candidate_key)=64),
 source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id) ON DELETE CASCADE,
 source_url TEXT NOT NULL,
 property_id TEXT NOT NULL CHECK(length(property_id) BETWEEN 1 AND 80),
 observed_at TIMESTAMPTZ NOT NULL,
 candidate_json TEXT NOT NULL CHECK(length(candidate_json) BETWEEN 2 AND 160000),
 created_at TIMESTAMPTZ NOT NULL,
 available_at TIMESTAMPTZ NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','leased','done','dead')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),
 lease_token TEXT,
 lease_until TIMESTAMPTZ,
 last_error TEXT CHECK(last_error IN('FANOUT_RETRY','RETRY_EXHAUSTED','EXPIRED')),
 finished_at TIMESTAMPTZ,
 CHECK(observed_at<=created_at AND expires_at>created_at),
 CHECK((status='leased' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (status<>'leased' AND lease_token IS NULL AND lease_until IS NULL)),
 CHECK((status IN('done','dead') AND finished_at IS NOT NULL)
    OR (status IN('pending','leased') AND finished_at IS NULL))
);
CREATE INDEX IF NOT EXISTS workspace_concert_notice_queue_due ON workspace_concert_notice_queue(source_id,available_at,candidate_key) WHERE status IN('pending','leased');
CREATE INDEX IF NOT EXISTS workspace_concert_notice_queue_expiry ON workspace_concert_notice_queue(expires_at,candidate_key) WHERE status IN('pending','leased');
