-- ADMIN READ-ONLY incident triage, including when the application flag is OFF.
-- Explicitly select the approved DB before using. No candidate JSON, sources,
-- keys, owner IDs or credentials leave the database. Live auth/approval
-- eligibility is reported separately by the protected cron health response.
SELECT status, last_error, count(*) AS total,
       min(created_at) AS oldest_created_at,
       min(available_at) FILTER (WHERE status IN ('pending','leased')) AS oldest_available_at,
       min(finished_at) FILTER (WHERE status IN ('done','dead')) AS oldest_finished_at
FROM public.workspace_concert_notice_queue
GROUP BY status,last_error
ORDER BY status,last_error;
