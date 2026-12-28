-- MANUAL, reviewed administrator operation, not an automatic migration.
-- Apply transactionally only to the explicitly authorized EventLink database
-- after 0001 through 0008. Existing role name is an error: do not widen a role silently.
-- NOLOGIN until the owner provisions a password through a secure channel.
CREATE ROLE eventlink_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
-- Apply only while connected to the explicitly authorized target database.
DO $runtime$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO eventlink_runtime', current_database());
END;
$runtime$;
GRANT USAGE ON SCHEMA public TO eventlink_runtime;

GRANT SELECT ON
  public.workspace_events, public.workspace_evidence, public.workspace_offers,
  public.workspace_sessions, public.workspace_watch_targets, public.workspace_watches,
  public.workspace_watch_changes, public.workspace_notifications, public.workspace_impact,
  public.workspace_quota, public.workspace_concert_sources, public.workspace_concert_runs,
  public.workspace_concert_meta, public.workspace_concert_observations
TO eventlink_runtime;
GRANT INSERT, UPDATE ON
  public.workspace_events, public.workspace_evidence, public.workspace_offers,
  public.workspace_concert_meta
TO eventlink_runtime;
GRANT INSERT, UPDATE, DELETE ON public.workspace_quota, public.workspace_impact,
  public.workspace_watch_targets, public.workspace_watches TO eventlink_runtime;
GRANT INSERT, DELETE ON public.workspace_sessions, public.workspace_watch_changes TO eventlink_runtime;
-- FOR KEY SHARE in reserveOwnerQuota requires UPDATE on at least one column.
GRANT UPDATE (expires_at) ON public.workspace_sessions TO eventlink_runtime;
-- Invoker-rights trigger inserts notification rows; the API only marks them read.
GRANT INSERT ON public.workspace_notifications TO eventlink_runtime;
GRANT UPDATE (read_at) ON public.workspace_notifications TO eventlink_runtime;
GRANT EXECUTE ON FUNCTION public.workspace_fan_out_change_fn() TO eventlink_runtime;

-- Registration, approval, enable/disable, and deletion remain admin-only.
GRANT UPDATE (next_sync_at, last_success_at, lease_token, lease_until, failures)
  ON public.workspace_concert_sources TO eventlink_runtime;
GRANT INSERT ON public.workspace_concert_runs TO eventlink_runtime;
GRANT UPDATE (completed_at, status, events_saved, warnings_json)
  ON public.workspace_concert_runs TO eventlink_runtime;
-- Append-only observations: retries use ON CONFLICT DO NOTHING.
GRANT INSERT ON public.workspace_concert_observations TO eventlink_runtime;

-- 0003/0004 canonical in-app store. No external delivery/outbox/attempt access.
-- Row locks require UPDATE on at least one column. Identity keys stay immutable.
GRANT SELECT, INSERT ON public.workspace_smart_notification_preferences TO eventlink_runtime;
GRANT UPDATE (enabled, requested_at, updated_at)
  ON public.workspace_smart_notification_preferences TO eventlink_runtime;
GRANT SELECT ON public.workspace_artist_subscriptions TO eventlink_runtime;
GRANT INSERT (id, owner_id, artist_key, artist_name, enabled, created_at, updated_at,
  smart_requested_at, smart_updated_at) ON public.workspace_artist_subscriptions TO eventlink_runtime;
GRANT UPDATE (artist_name, enabled, updated_at, smart_requested_at, smart_updated_at)
  ON public.workspace_artist_subscriptions TO eventlink_runtime;

-- 0005 direct source continuity only; identity and deletion are admin-only.
GRANT SELECT, INSERT ON public.workspace_concert_notice_snapshots TO eventlink_runtime;
GRANT UPDATE (observed_at, current_json, previous_json, continuous)
  ON public.workspace_concert_notice_snapshots TO eventlink_runtime;

-- 0006 transactional handoff. Payload, consent-independent identity and
-- expiry are immutable; only bounded retry state may be updated.
GRANT SELECT, INSERT ON public.workspace_concert_notice_queue TO eventlink_runtime;
GRANT UPDATE (available_at, status, attempts, lease_token, lease_until, last_error, finished_at)
  ON public.workspace_concert_notice_queue TO eventlink_runtime;
-- Manual delta AFTER reviewed 0008, for existing restricted runtime role only.
GRANT SELECT, INSERT ON public.workspace_event_discovery_jobs TO eventlink_runtime;
GRANT UPDATE (status, attempts, available_at, lease_token, lease_until, finished_at, saved, last_error)
  ON public.workspace_event_discovery_jobs TO eventlink_runtime;
