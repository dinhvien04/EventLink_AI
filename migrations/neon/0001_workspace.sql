-- Neon / PostgreSQL 17. Apply once using a direct connection with psql -1.
-- Do not mix this migration directory with the SQLite/D1 migration runner.
-- Public catalog data is written only by a trusted server-side ingestion adapter.
CREATE TABLE IF NOT EXISTS workspace_events (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
  organizer TEXT, starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ, timezone TEXT,
  venue TEXT, city TEXT, country TEXT,
  official_url TEXT, accessibility_json TEXT NOT NULL CHECK(jsonb_typeof(accessibility_json::jsonb)='object'),
  updated_at TIMESTAMPTZ NOT NULL
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_events_city_start ON workspace_events(lower(city), starts_at, id);
-- workspace-statement
CREATE TABLE IF NOT EXISTS workspace_evidence (
  id TEXT NOT NULL, event_id TEXT NOT NULL REFERENCES workspace_events(id) ON DELETE CASCADE,
  url TEXT NOT NULL, title TEXT NOT NULL, source_type TEXT NOT NULL
    CHECK(source_type IN ('official_organizer','authorized_seller','secondary','unknown')),
  retrieved_at TIMESTAMPTZ NOT NULL, claim TEXT NOT NULL, excerpt TEXT, limitations TEXT,
  PRIMARY KEY(event_id,id)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_evidence_event ON workspace_evidence(event_id);
-- workspace-statement
CREATE TABLE IF NOT EXISTS workspace_offers (
  event_id TEXT NOT NULL REFERENCES workspace_events(id) ON DELETE CASCADE,
  id TEXT NOT NULL, category TEXT NOT NULL,
  seating_type TEXT NOT NULL CHECK(seating_type IN ('standing','seated','unknown')),
  price_min BIGINT CHECK(price_min IS NULL OR price_min >= 0),
  price_max BIGINT CHECK(price_max IS NULL OR price_max >= 0),
  currency TEXT, status TEXT NOT NULL CHECK(status IN ('AVAILABLE_VERIFIED','ON_SALE_UNVERIFIED','UPCOMING_RELEASE','SOLD_OUT','CLOSED_OR_ENDED','UNKNOWN')),
  booking_url TEXT, checked_at TIMESTAMPTZ, evidence_ids_json TEXT NOT NULL CHECK(jsonb_typeof(evidence_ids_json::jsonb)='array'),
  PRIMARY KEY (event_id,id), CHECK(price_min IS NULL OR price_max IS NULL OR price_min <= price_max)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_offers_event_currency ON workspace_offers(event_id,currency,price_min);
-- workspace-statement
-- Cookie contains a random capability; only its SHA-256 digest is persisted.
CREATE TABLE IF NOT EXISTS workspace_sessions (
  id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL, expires_at TIMESTAMPTZ NOT NULL
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_sessions_expiry ON workspace_sessions(expires_at);
-- workspace-statement
-- One shared check target for every canonical (event, offer) pair.
-- Empty offer_key means event-level watch (never invent a category status).
CREATE TABLE IF NOT EXISTS workspace_watch_targets (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES workspace_events(id) ON DELETE CASCADE,
  offer_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK(status IN ('AVAILABLE_VERIFIED','ON_SALE_UNVERIFIED','UPCOMING_RELEASE','SOLD_OUT','CLOSED_OR_ENDED','UNKNOWN')),
  last_known_status TEXT CHECK(last_known_status IN ('AVAILABLE_VERIFIED','ON_SALE_UNVERIFIED','UPCOMING_RELEASE','SOLD_OUT','CLOSED_OR_ENDED')),
  checked_at TIMESTAMPTZ, last_attempt_at TIMESTAMPTZ, next_check_at TIMESTAMPTZ NOT NULL,
  release_at TIMESTAMPTZ, release_evidence_json TEXT, observation_json TEXT, last_error TEXT,
  failures INTEGER NOT NULL DEFAULT 0 CHECK(failures >= 0),
  lease_token TEXT, lease_until TIMESTAMPTZ,
  UNIQUE(event_id,offer_key)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_targets_due ON workspace_watch_targets(next_check_at,lease_until);
-- workspace-statement
CREATE TABLE IF NOT EXISTS workspace_watches (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES workspace_sessions(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES workspace_watch_targets(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), notify_status INTEGER NOT NULL DEFAULT 1 CHECK(notify_status IN (0,1)),
  notify_release INTEGER NOT NULL DEFAULT 1 CHECK(notify_release IN (0,1)),
  created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE(owner_id,target_id)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_watches_owner ON workspace_watches(owner_id,created_at DESC,id);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_watches_target ON workspace_watches(target_id,enabled);
-- workspace-statement
CREATE TABLE IF NOT EXISTS workspace_watch_changes (
  id TEXT PRIMARY KEY, target_id TEXT NOT NULL REFERENCES workspace_watch_targets(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('STATUS_CHANGED','RELEASE_CHANGED','RELEASE_DUE')),
  old_value TEXT, new_value TEXT NOT NULL, observed_at TIMESTAMPTZ NOT NULL,
  evidence_json TEXT NOT NULL CHECK(jsonb_typeof(evidence_json::jsonb)='array')
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_changes_target ON workspace_watch_changes(target_id,observed_at DESC);
-- workspace-statement
CREATE TABLE IF NOT EXISTS workspace_notifications (
  id TEXT PRIMARY KEY, watch_id TEXT NOT NULL REFERENCES workspace_watches(id) ON DELETE CASCADE,
  change_id TEXT NOT NULL REFERENCES workspace_watch_changes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL, read_at TIMESTAMPTZ,
  -- Stored inbox item only, never an email/push delivery receipt.
  UNIQUE(watch_id,change_id)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_notifications_watch ON workspace_notifications(watch_id,created_at DESC);
-- workspace-statement
CREATE OR REPLACE FUNCTION workspace_fan_out_change_fn() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $workspace$
BEGIN
  INSERT INTO public.workspace_notifications(id,watch_id,change_id,created_at)
  SELECT NEW.id || ':' || w.id, w.id, NEW.id, NEW.observed_at
  FROM public.workspace_watches w
  JOIN public.workspace_sessions s ON s.id=w.owner_id
  WHERE w.target_id=NEW.target_id AND w.enabled=1 AND s.expires_at>NEW.observed_at
    AND ((NEW.kind='STATUS_CHANGED' AND w.notify_status=1)
      OR (NEW.kind IN ('RELEASE_CHANGED','RELEASE_DUE') AND w.notify_release=1))
  ON CONFLICT (watch_id,change_id) DO NOTHING;
  RETURN NEW;
END;
$workspace$;
-- workspace-statement
CREATE OR REPLACE TRIGGER workspace_fan_out_change
AFTER INSERT ON workspace_watch_changes
FOR EACH ROW EXECUTE FUNCTION workspace_fan_out_change_fn();
-- workspace-statement

-- Impact records are private and user-entered, not analytics.
-- A plan/baseline is a snapshot of amounts/time, not a record of precise location.
CREATE TABLE IF NOT EXISTS workspace_impact (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES workspace_sessions(id) ON DELETE CASCADE,
  plan_id TEXT, currency TEXT NOT NULL,
  baseline_cost BIGINT CHECK(baseline_cost IS NULL OR baseline_cost >= 0),
  baseline_minutes INTEGER CHECK(baseline_minutes IS NULL OR baseline_minutes >= 0),
  expected_cost BIGINT CHECK(expected_cost IS NULL OR expected_cost >= 0),
  expected_minutes INTEGER CHECK(expected_minutes IS NULL OR expected_minutes >= 0),
  actual_cost BIGINT CHECK(actual_cost IS NULL OR actual_cost >= 0),
  actual_minutes INTEGER CHECK(actual_minutes IS NULL OR actual_minutes >= 0),
  baseline_label TEXT NOT NULL, comparison_label TEXT NOT NULL,
  basis TEXT NOT NULL CHECK(basis IN ('estimated','user_recorded','unknown')), recorded_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_impact_owner ON workspace_impact(owner_id,recorded_at DESC,id);
-- workspace-statement
-- Atomic, shared (across instances) daily budget reservations.
CREATE TABLE IF NOT EXISTS workspace_quota (
  bucket TEXT NOT NULL, period DATE NOT NULL, used INTEGER NOT NULL CHECK(used>=0),
  PRIMARY KEY(bucket,period)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_quota_period ON workspace_quota(period);
-- workspace-statement

CREATE INDEX IF NOT EXISTS workspace_notifications_change ON workspace_notifications(change_id);
