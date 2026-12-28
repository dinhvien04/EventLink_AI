-- MANUAL, reviewed administrator operation, not an automatic migration.
-- Apply transactionally only to the explicitly authorized EventLink database
-- after 0001 and 0002. Existing role name is an error: do not widen a role silently.
-- NOLOGIN until the owner provisions a password through a secure channel.
CREATE ROLE eventlink_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE neondb TO eventlink_runtime;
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
