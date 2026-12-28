-- Review-only additive source continuity; apply after C canonical 0004.
-- Non-personal trusted direct source baseline, not an inbox or a scheduler.
CREATE TABLE IF NOT EXISTS workspace_concert_notice_snapshots (
 source_id TEXT NOT NULL REFERENCES workspace_concert_sources(id) ON DELETE CASCADE,
 occurrence_key TEXT NOT NULL,
 observed_at TIMESTAMPTZ NOT NULL,
 current_json TEXT NOT NULL,
 previous_json TEXT,
 continuous INTEGER NOT NULL DEFAULT 1 CHECK(continuous IN(0,1)),
 PRIMARY KEY(source_id,occurrence_key)
);
