-- Additive concert catalog. Canonical events/evidence/offers remain in 0001.
-- Apply transactionally using a direct, authorized migration connection.
CREATE TABLE IF NOT EXISTS workspace_concert_sources (
  id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('listing','event')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  next_sync_at TIMESTAMPTZ NOT NULL, last_success_at TIMESTAMPTZ,
  lease_token TEXT, lease_until TIMESTAMPTZ, failures INTEGER NOT NULL DEFAULT 0 CHECK(failures >= 0)
);
CREATE INDEX IF NOT EXISTS workspace_concert_sources_due ON workspace_concert_sources(enabled,next_sync_at,lease_until);
CREATE TABLE IF NOT EXISTS workspace_concert_runs (
  id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id),
  started_at TIMESTAMPTZ NOT NULL, completed_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK(status IN ('running','success','partial','failed')),
  events_saved INTEGER NOT NULL DEFAULT 0 CHECK(events_saved >= 0),
  warnings_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS workspace_concert_runs_started ON workspace_concert_runs(started_at DESC);
CREATE TABLE IF NOT EXISTS workspace_concert_meta (
  event_id TEXT PRIMARY KEY REFERENCES workspace_events(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id),
  artist_names_json TEXT NOT NULL DEFAULT '[]',
  on_sale_at TIMESTAMPTZ, evidence_json TEXT NOT NULL DEFAULT '[]',
  last_synced_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS workspace_concert_observations (
  source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id),
  event_id TEXT NOT NULL REFERENCES workspace_events(id) ON DELETE CASCADE,
  offer_id TEXT NOT NULL, observed_at TIMESTAMPTZ NOT NULL,
  price_min BIGINT CHECK(price_min IS NULL OR price_min >= 0),
  price_max BIGINT CHECK(price_max IS NULL OR price_max >= 0), currency TEXT,
  status TEXT NOT NULL CHECK(status IN ('AVAILABLE_VERIFIED','ON_SALE_UNVERIFIED','UPCOMING_RELEASE','SOLD_OUT','CLOSED_OR_ENDED','UNKNOWN')),
  evidence_json TEXT NOT NULL, PRIMARY KEY(source_id,event_id,offer_id,observed_at),
  FOREIGN KEY(event_id,offer_id) REFERENCES workspace_offers(event_id,id) ON DELETE CASCADE,
  CHECK(price_min IS NULL OR price_max IS NULL OR price_min <= price_max)
);
CREATE INDEX IF NOT EXISTS workspace_concert_observations_offer ON workspace_concert_observations(event_id,offer_id,observed_at DESC,source_id);
CREATE INDEX IF NOT EXISTS workspace_concert_events_start ON workspace_events(category, starts_at, id);
