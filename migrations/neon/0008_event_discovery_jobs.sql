-- Daily nationwide discovery jobs; no cron registration or source approval.
CREATE TABLE IF NOT EXISTS workspace_event_discovery_jobs (
 local_day TEXT NOT NULL,
 task_key TEXT NOT NULL CHECK(task_key IN ('vn-concert','vn-events','north','central','south','city-concert','city-events','vn-community')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','leased','done','dead')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),
 available_at TIMESTAMPTZ NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL,
 lease_token TEXT,
 lease_until TIMESTAMPTZ,
 finished_at TIMESTAMPTZ,
 saved INTEGER NOT NULL DEFAULT 0 CHECK(saved BETWEEN 0 AND 12),
 last_error TEXT CHECK(length(last_error)<=80),
 PRIMARY KEY (local_day,task_key),
 CHECK((status='leased' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) OR
       (status<>'leased' AND lease_token IS NULL AND lease_until IS NULL)),
 CHECK((status IN ('done','dead') AND finished_at IS NOT NULL) OR
       (status IN ('pending','leased') AND finished_at IS NULL))
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_event_discovery_due ON workspace_event_discovery_jobs(status,available_at,local_day,task_key);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_events_start_category ON workspace_events(starts_at,category,id);
