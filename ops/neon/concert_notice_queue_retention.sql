-- ADMIN REVIEW ONLY: run on the specifically approved database, not as a
-- runtime grant, automatic migration, or new scheduler. Verify source rights
-- and the targeted DB first. Make terminal rows eligible for deletion after seven days
-- under the proposed policy; review aggregate incident counts first.
-- If a source's retention permission is shorter, do not activate until an
-- approved shorter policy is implemented for all evidence stores.
-- This bounded batch never deletes nonterminal rows or live leases and never
-- resets a dead candidate for delivery. Repeat manually until no rows remain.
WITH eligible AS (
 SELECT candidate_key FROM public.workspace_concert_notice_queue
 WHERE status IN ('done','dead') AND finished_at < now() - interval '7 days'
 AND expires_at <= now() AND lease_token IS NULL AND lease_until IS NULL
 ORDER BY finished_at,candidate_key LIMIT 500 FOR UPDATE SKIP LOCKED
), removed AS (
 DELETE FROM public.workspace_concert_notice_queue q
 USING eligible e WHERE q.candidate_key=e.candidate_key
 AND q.status IN ('done','dead') AND q.finished_at < now() - interval '7 days'
 AND q.expires_at <= now() AND q.lease_token IS NULL AND q.lease_until IS NULL
 RETURNING q.status
)
SELECT status,count(*) AS removed FROM removed GROUP BY status;
