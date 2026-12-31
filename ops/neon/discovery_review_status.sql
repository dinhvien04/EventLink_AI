-- Operator summary only. saved on a job counts catalog writes, never proposals.
SELECT local_day, reason, confidence, decision, count(*) AS proposals
FROM public.workspace_discovery_review
WHERE expires_at > now()
GROUP BY local_day, reason, confidence, decision
ORDER BY local_day DESC, reason, confidence, decision;
