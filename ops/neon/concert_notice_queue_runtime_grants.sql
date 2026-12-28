-- Manual incremental delta for an EXISTING reviewed eventlink_runtime role.
-- Apply only after 0006 on the explicitly authorized database. Never both
-- this delta and the full role bootstrap as a separate privilege workflow.
GRANT SELECT, INSERT ON public.workspace_concert_notice_queue TO eventlink_runtime;
GRANT UPDATE (available_at, status, attempts, lease_token, lease_until, last_error, finished_at)
  ON public.workspace_concert_notice_queue TO eventlink_runtime;
