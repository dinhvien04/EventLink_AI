-- Requires 0001, 0002, 0007, 0009. No dependency on the discovery queue.
-- One public event id still identifies exactly one performance. All existing
-- offers, observations, evidence and watch targets retain their original keys.
CREATE TABLE IF NOT EXISTS workspace_catalog_programs (
  id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 160),
  title TEXT NOT NULL CHECK(length(trim(title))>0)
);
CREATE TABLE IF NOT EXISTS workspace_catalog_venues (
  id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 160),
  name TEXT NOT NULL CHECK(length(trim(name))>0),
  city TEXT NOT NULL CHECK(length(trim(city))>0),
  country TEXT NOT NULL CHECK(length(trim(country))>0)
);
CREATE INDEX IF NOT EXISTS workspace_catalog_venue_lookup ON workspace_catalog_venues(country,city,name);
CREATE TABLE IF NOT EXISTS workspace_catalog_sessions (
  event_id TEXT PRIMARY KEY REFERENCES workspace_events(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES workspace_catalog_programs(id),
  venue_id TEXT REFERENCES workspace_catalog_venues(id),
  reviewed_revision TIMESTAMPTZ NOT NULL,
  review_ref TEXT NOT NULL CHECK(length(trim(review_ref)) BETWEEN 1 AND 256),
  UNIQUE(event_id,venue_id)
);
CREATE INDEX IF NOT EXISTS workspace_sessions_program ON workspace_catalog_sessions(program_id,event_id);
CREATE INDEX IF NOT EXISTS workspace_sessions_venue ON workspace_catalog_sessions(venue_id,event_id);

-- Names are not identifiers. Same-name artists can be separate people.
CREATE TABLE IF NOT EXISTS workspace_catalog_artists (
  id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 160),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120)
);
CREATE TABLE IF NOT EXISTS workspace_session_artists (
  event_id TEXT NOT NULL REFERENCES workspace_catalog_sessions(event_id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES workspace_catalog_artists(id),
  position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 20),
  evidence_id TEXT NOT NULL,
  PRIMARY KEY(event_id,artist_id), UNIQUE(event_id,position),
  FOREIGN KEY(event_id,evidence_id) REFERENCES workspace_evidence(event_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS workspace_sessions_artist ON workspace_session_artists(artist_id,event_id);

-- One shared point per venue. No grant follows from a name or city match.
CREATE TABLE IF NOT EXISTS workspace_venue_points (
  venue_id TEXT PRIMARY KEY REFERENCES workspace_catalog_venues(id),
  latitude_e6 INTEGER NOT NULL CHECK(latitude_e6 BETWEEN -90000000 AND 90000000),
  longitude_e6 INTEGER NOT NULL CHECK(longitude_e6 BETWEEN -180000000 AND 180000000),
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%' AND length(source_url)<=2048),
  permission_ref TEXT NOT NULL CHECK(length(trim(permission_ref)) BETWEEN 1 AND 160),
  verified_at TIMESTAMPTZ NOT NULL, expires_at TIMESTAMPTZ NOT NULL CHECK(expires_at>verified_at),
  revoked_at TIMESTAMPTZ,
  UNIQUE(venue_id,verified_at)
);
CREATE INDEX IF NOT EXISTS workspace_venue_points_bbox ON workspace_venue_points(latitude_e6,longitude_e6,venue_id);
CREATE TABLE IF NOT EXISTS workspace_session_point_grants (
  event_id TEXT PRIMARY KEY, venue_id TEXT NOT NULL, verified_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK(expires_at>verified_at),
  legacy INTEGER NOT NULL DEFAULT 0 CHECK(legacy IN (0,1)),
  revoked_at TIMESTAMPTZ,
  FOREIGN KEY(event_id,venue_id) REFERENCES workspace_catalog_sessions(event_id,venue_id) ON DELETE CASCADE,
  FOREIGN KEY(venue_id,verified_at) REFERENCES workspace_venue_points(venue_id,verified_at)
);
CREATE INDEX IF NOT EXISTS workspace_grants_venue ON workspace_session_point_grants(venue_id,verified_at);

-- Read projections omit operator notes and suppress links after a schedule edit.
CREATE OR REPLACE VIEW workspace_public_sessions AS
SELECT s.event_id,s.program_id,v.id AS venue_id
FROM workspace_catalog_sessions s JOIN workspace_events e
  ON e.id=s.event_id AND e.updated_at=s.reviewed_revision
LEFT JOIN workspace_catalog_venues v ON v.id=s.venue_id
 AND v.name=e.venue AND v.city=e.city AND v.country=e.country;
CREATE OR REPLACE VIEW workspace_public_session_artists AS
SELECT s.event_id,a.id AS artist_id,a.name,l.position,l.evidence_id
FROM workspace_public_sessions s
JOIN workspace_session_artists l ON l.event_id=s.event_id
JOIN workspace_catalog_artists a ON a.id=l.artist_id
JOIN workspace_evidence p ON p.event_id=s.event_id AND p.id=l.evidence_id
WHERE p.claim='artist_names' AND p.source_type IN ('official_organizer','authorized_seller');
CREATE OR REPLACE VIEW workspace_public_session_points AS
SELECT s.event_id,v.name AS venue,v.city,p.latitude_e6,p.longitude_e6,p.source_url,p.verified_at,
  CASE WHEN g.expires_at<p.expires_at THEN g.expires_at ELSE p.expires_at END AS expires_at
FROM workspace_public_sessions s
JOIN workspace_catalog_venues v ON v.id=s.venue_id
JOIN workspace_session_point_grants g ON g.event_id=s.event_id AND g.venue_id=v.id
JOIN workspace_venue_points p ON p.venue_id=g.venue_id AND p.verified_at=g.verified_at
WHERE g.revoked_at IS NULL AND p.revoked_at IS NULL
  AND (g.legacy=0 OR EXISTS (
    SELECT 1 FROM workspace_catalog_locations old WHERE old.event_id=s.event_id
      AND old.venue=v.name AND old.city=v.city AND old.latitude_e6=p.latitude_e6
      AND old.longitude_e6=p.longitude_e6 AND old.source_url=p.source_url
      AND old.permission_ref=p.permission_ref AND old.verified_at=p.verified_at
      AND old.expires_at>=g.expires_at
  ));

-- PostgreSQL-only point protection. Changing a coordinate or its provenance
-- must never silently transfer a grant to a new revision.
CREATE OR REPLACE FUNCTION public.workspace_protect_venue_point() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $protect$
BEGIN
  IF (OLD.venue_id,OLD.latitude_e6,OLD.longitude_e6,OLD.source_url,OLD.permission_ref,OLD.verified_at)
      IS DISTINCT FROM
     (NEW.venue_id,NEW.latitude_e6,NEW.longitude_e6,NEW.source_url,NEW.permission_ref,NEW.verified_at)
    OR NEW.expires_at>OLD.expires_at
    OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
  THEN RAISE EXCEPTION 'Reapprove venue point and session grants before replacing this revision';
  END IF;
  RETURN NEW;
END $protect$;
CREATE OR REPLACE TRIGGER workspace_protect_venue_point
BEFORE UPDATE ON public.workspace_venue_points
FOR EACH ROW EXECUTE FUNCTION public.workspace_protect_venue_point();
