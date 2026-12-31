-- Run with operator visibility before enabling the new read path.
-- Missing links, stale grants and unexpected changes must be reconciled.
SELECT (SELECT count(*) FROM workspace_events) AS performances,
       (SELECT count(*) FROM workspace_public_sessions) AS linked,
       (SELECT count(DISTINCT program_id) FROM workspace_public_sessions) AS programs,
       (SELECT count(DISTINCT venue_id) FROM workspace_public_sessions) AS venues,
       (SELECT count(DISTINCT artist_id) FROM workspace_public_session_artists) AS artists,
       (SELECT count(*) FROM workspace_public_session_points
        WHERE verified_at<=CURRENT_TIMESTAMP AND expires_at>CURRENT_TIMESTAMP) AS points;

-- Compare by event, exact coordinates, source and window, not counts alone.
WITH old_points AS (
  SELECT g.event_id,g.latitude_e6,g.longitude_e6,g.source_url,g.verified_at,g.expires_at
  FROM workspace_catalog_locations g JOIN workspace_events e
    ON e.id=g.event_id AND e.city=g.city AND e.venue=g.venue
  WHERE g.verified_at<=CURRENT_TIMESTAMP AND g.expires_at>CURRENT_TIMESTAMP
), new_points AS (
  SELECT event_id,latitude_e6,longitude_e6,source_url,verified_at,expires_at
  FROM workspace_public_session_points
  WHERE verified_at<=CURRENT_TIMESTAMP AND expires_at>CURRENT_TIMESTAMP
)
SELECT 'missing_or_changed' AS status, event_id FROM
  (SELECT * FROM old_points EXCEPT SELECT * FROM new_points) removed
UNION ALL
SELECT 'new_or_changed', event_id FROM
  (SELECT * FROM new_points EXCEPT SELECT * FROM old_points) added;

SELECT e.id AS unlinked_or_stale
FROM workspace_events e LEFT JOIN workspace_public_sessions s ON s.event_id=e.id
WHERE s.event_id IS NULL OR (e.venue IS NOT NULL AND e.city IS NOT NULL AND s.venue_id IS NULL);
