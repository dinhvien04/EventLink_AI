-- Operator only. Retain terminal records for 30 days for incident review.
-- Run manually after reviewing counts; runtime role has no DELETE grant.
DELETE FROM public.workspace_event_discovery_jobs
WHERE status IN ('done','dead') AND finished_at < now() - interval '30 days';
