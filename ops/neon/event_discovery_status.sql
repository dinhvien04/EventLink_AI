-- Operator read-only, no source URLs or personal data.
SELECT local_day, status, last_error, count(*) AS jobs, sum(saved) AS saved
FROM public.workspace_event_discovery_jobs
GROUP BY local_day,status,last_error ORDER BY local_day DESC,status,last_error;
