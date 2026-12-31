-- Operator only. Execute as ONE serializable transaction, inspect then commit.
-- Only previously reviewed imports. Never infer shared programs or artist
-- identity from names. Re-running does not change curated links or grants.
CREATE TEMP TABLE relation_input ON COMMIT DROP AS
SELECT e.id,e.title,e.venue,e.city,e.country,e.updated_at,i.review_ref,
  CASE WHEN length(trim(e.venue))>0 AND length(trim(e.city))>0 AND length(trim(e.country))>0
    THEN 'venue_'||min(e.id) OVER (PARTITION BY e.country,e.city,e.venue) END AS venue_id
FROM workspace_events e JOIN (
  SELECT DISTINCT ON (event_id) event_id,review_ref,observed_at
  FROM workspace_catalog_imports ORDER BY event_id,observed_at DESC,source_id
) i ON i.event_id=e.id AND i.observed_at=e.updated_at;

INSERT INTO workspace_catalog_programs(id,title)
SELECT 'program_'||id,title FROM relation_input r
WHERE NOT EXISTS(SELECT 1 FROM workspace_catalog_sessions s WHERE s.event_id=r.id)
ON CONFLICT(id) DO NOTHING;
INSERT INTO workspace_catalog_venues(id,name,city,country)
SELECT DISTINCT venue_id,venue,city,country FROM relation_input r
WHERE venue_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM workspace_catalog_venues v WHERE v.name=r.venue AND v.city=r.city AND v.country=r.country)
ON CONFLICT(id) DO NOTHING;
-- A second venue with the same display label needs an explicit operator choice.
INSERT INTO workspace_catalog_sessions(event_id,program_id,venue_id,reviewed_revision,review_ref)
SELECT r.id,'program_'||r.id,
 (SELECT v.id FROM workspace_catalog_venues v WHERE v.name=r.venue AND v.city=r.city AND v.country=r.country),
 r.updated_at,r.review_ref FROM relation_input r
WHERE NOT EXISTS(SELECT 1 FROM workspace_catalog_sessions s WHERE s.event_id=r.id)
ON CONFLICT(event_id) DO NOTHING;

-- Snapshot only exact existing grants. Conflicting coordinates or provenance
-- abort the transaction instead of choosing a winner or widening permission.
CREATE TEMP TABLE relation_points ON COMMIT DROP AS
SELECT s.venue_id,g.* FROM workspace_public_sessions s
JOIN relation_input r ON r.id=s.event_id
JOIN workspace_catalog_locations g ON g.event_id=s.event_id AND g.city=r.city AND g.venue=r.venue
WHERE s.venue_id IS NOT NULL AND g.verified_at<=CURRENT_TIMESTAMP AND g.expires_at>CURRENT_TIMESTAMP
 AND NOT EXISTS(SELECT 1 FROM workspace_session_point_grants x WHERE x.event_id=g.event_id);
INSERT INTO workspace_venue_points(venue_id,latitude_e6,longitude_e6,source_url,permission_ref,verified_at,expires_at)
SELECT venue_id,latitude_e6,longitude_e6,source_url,permission_ref,verified_at,max(expires_at)
FROM relation_points GROUP BY venue_id,latitude_e6,longitude_e6,source_url,permission_ref,verified_at
ON CONFLICT(venue_id) DO NOTHING;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM relation_points r JOIN workspace_venue_points p USING(venue_id)
   WHERE p.latitude_e6<>r.latitude_e6 OR p.longitude_e6<>r.longitude_e6 OR p.source_url<>r.source_url
   OR p.permission_ref<>r.permission_ref OR p.verified_at<>r.verified_at OR p.expires_at<r.expires_at OR p.revoked_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Review conflicting venue points before cutover'; END IF;
END $check$;
INSERT INTO workspace_session_point_grants(event_id,venue_id,verified_at,expires_at,legacy)
SELECT event_id,venue_id,verified_at,expires_at,1 FROM relation_points
ON CONFLICT(event_id) DO NOTHING;

-- A single unambiguous, exact performer claim is required. Stage identities
-- per performance until the operator reconciles external artist identifiers.
CREATE TEMP TABLE relation_artists ON COMMIT DROP AS
SELECT r.id AS event_id, a.name, a.ord AS position, 'artist_'||r.id||'_'||a.ord AS artist_id,
 (SELECT min(p.id) FROM workspace_evidence p WHERE p.event_id=r.id
  AND p.claim='artist_names' AND p.source_type IN ('official_organizer','authorized_seller')
  AND p.retrieved_at<=CURRENT_TIMESTAMP AND p.excerpt IN ('performer.name='||n.names,'_embedded.attractions.name='||n.names)
  HAVING count(*)=1) AS proof
FROM relation_input r JOIN workspace_public_sessions s ON s.event_id=r.id
JOIN workspace_concert_meta m ON m.event_id=r.id AND m.last_synced_at=r.updated_at
CROSS JOIN LATERAL (SELECT string_agg(value,'; ' ORDER BY ord) AS names
  FROM jsonb_array_elements_text(m.artist_names_json::jsonb) WITH ORDINALITY AS x(value,ord)) n
CROSS JOIN LATERAL jsonb_array_elements_text(m.artist_names_json::jsonb) WITH ORDINALITY AS a(name,ord)
WHERE NOT EXISTS(SELECT 1 FROM workspace_session_artists l WHERE l.event_id=r.id);
INSERT INTO workspace_catalog_artists(id,name)
SELECT artist_id,name FROM relation_artists WHERE proof IS NOT NULL ON CONFLICT(id) DO NOTHING;
INSERT INTO workspace_session_artists(event_id,artist_id,position,evidence_id)
SELECT event_id,artist_id,position,proof FROM relation_artists WHERE proof IS NOT NULL;
