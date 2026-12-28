-- Additive; requires 0001 and 0002 only. No extensions or background jobs.
CREATE OR REPLACE FUNCTION public.workspace_catalog_fold(value text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT trim(regexp_replace(translate(lower(normalize(coalesce(value,''), NFC)), 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ', 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'), '[^a-z0-9]+', ' ', 'g'))
$$;
CREATE INDEX IF NOT EXISTS workspace_catalog_event_text ON workspace_events USING gin
 (to_tsvector('simple'::regconfig,public.workspace_catalog_fold(coalesce(title,'')||' '||coalesce(organizer,'')||' '||coalesce(venue,'')||' '||coalesce(city,''))));
CREATE INDEX IF NOT EXISTS workspace_catalog_artist_text ON workspace_concert_meta USING gin
 (to_tsvector('simple'::regconfig,public.workspace_catalog_fold(artist_names_json)));
CREATE INDEX IF NOT EXISTS workspace_catalog_city_start ON workspace_events
 (public.workspace_catalog_fold(city),starts_at,id);
CREATE INDEX IF NOT EXISTS workspace_catalog_start ON workspace_events(starts_at,id);
CREATE INDEX IF NOT EXISTS workspace_catalog_evidence_recent ON workspace_evidence(event_id,retrieved_at DESC,id);
CREATE INDEX IF NOT EXISTS workspace_catalog_identity_proof ON workspace_evidence(event_id,url,retrieved_at)
 WHERE claim='event_identity' AND source_type IN ('official_organizer','authorized_seller');
CREATE TABLE IF NOT EXISTS workspace_catalog_imports (
 source_id text NOT NULL REFERENCES workspace_concert_sources(id),
 occurrence_key text NOT NULL CHECK(length(occurrence_key) BETWEEN 1 AND 160),
 event_id text NOT NULL REFERENCES workspace_events(id) ON DELETE CASCADE,
 revision_sha text NOT NULL CHECK(length(revision_sha)=64),
 review_ref text NOT NULL,
 observed_at timestamptz NOT NULL, imported_at timestamptz NOT NULL,
 PRIMARY KEY(source_id,occurrence_key), UNIQUE(source_id,event_id)
);
