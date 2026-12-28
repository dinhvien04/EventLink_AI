-- SYNTHETIC contract-test tables ONLY. Agent C owns actual Neon migrations.
CREATE TABLE fixture_discovery_jobs(
 day TEXT NOT NULL, task_key TEXT NOT NULL, expires_at TEXT NOT NULL,
 available_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending', lease_token TEXT, lease_until TEXT,
 last_error TEXT, PRIMARY KEY(day,task_key)
);
CREATE TABLE fixture_discovery_observations(
 event_id TEXT PRIMARY KEY, observed_at TEXT NOT NULL, payload TEXT NOT NULL
);
