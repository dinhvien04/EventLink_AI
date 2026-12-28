-- Manual delta AFTER reviewed 0008, for existing restricted runtime role only.
GRANT SELECT, INSERT ON public.workspace_event_discovery_jobs TO eventlink_runtime;
GRANT UPDATE (status, attempts, available_at, lease_token, lease_until, finished_at, saved, last_error)
  ON public.workspace_event_discovery_jobs TO eventlink_runtime;
