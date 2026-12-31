-- Operator-only parameterized statement AFTER a reviewed import. Bind
-- $1 revision, $2 review commit URL, $3 event_id, $4 current permission_ref.
-- Recheck source rights before use. Zero rows requires reconciliation.
UPDATE public.workspace_discovery_review AS r
SET decision='ACCEPTED', review_ref=$2
FROM public.workspace_catalog_imports AS i
JOIN public.workspace_events AS e ON e.id=i.event_id
JOIN public.workspace_concert_sources AS s ON s.id=i.source_id
WHERE r.revision=$1 AND r.decision='PENDING' AND r.permission_ref=$4
  AND r.observed_at<=now() AND r.expires_at>now()
  AND i.review_ref=$2 AND i.event_id=$3 AND i.observed_at>=r.observed_at
  AND e.updated_at=i.observed_at AND s.url=r.source_url AND e.official_url=s.url
  AND e.title=r.facts_json::jsonb->>'title' AND e.category=r.facts_json::jsonb->>'category'
  AND e.city IS NOT DISTINCT FROM (r.facts_json::jsonb->>'city')
  AND e.venue IS NOT DISTINCT FROM (r.facts_json::jsonb->>'venue')
  AND e.starts_at=(r.facts_json::jsonb->>'startsAt')::timestamptz
  AND e.ends_at IS NOT DISTINCT FROM (r.facts_json::jsonb->>'endsAt')::timestamptz
  AND (r.facts_json::jsonb->>'state' IS NULL OR EXISTS (
    SELECT 1 FROM public.workspace_evidence AS p
    WHERE p.event_id=e.id AND p.url=s.url AND p.claim='event_lifecycle'
      AND p.retrieved_at=i.observed_at AND p.source_type IN ('official_organizer','authorized_seller')
      AND p.excerpt='eventStatus=' || (r.facts_json::jsonb->>'state')
  ))
RETURNING r.revision;
