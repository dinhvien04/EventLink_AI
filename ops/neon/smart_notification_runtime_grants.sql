-- REVIEW-ONLY extension to #18, after 0003 + 0004 and after separately
-- authorized creation of eventlink_runtime. Never run as automatic migration.
-- Existing #18 grants remain necessary for canonical inbox/watch/session access.
GRANT SELECT, INSERT, UPDATE ON public.workspace_smart_notification_preferences TO eventlink_runtime;
GRANT SELECT, INSERT ON public.workspace_artist_subscriptions TO eventlink_runtime;
GRANT UPDATE (artist_name,enabled,updated_at,smart_requested_at,smart_updated_at)
  ON public.workspace_artist_subscriptions TO eventlink_runtime;
-- SELECT/INSERT and UPDATE(read_at) on workspace_notifications are in #18.
-- FK erasure/cascade uses the parent session deletion; no direct DELETE grant.
-- No rights on external delivery preferences, outbox, attempts or source admin.
