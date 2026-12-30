-- Optional, operator-managed public venue coordinates. No personal locations.
CREATE TABLE IF NOT EXISTS workspace_catalog_locations (
  event_id TEXT PRIMARY KEY REFERENCES workspace_events(id) ON DELETE CASCADE,
  venue TEXT NOT NULL CHECK(length(trim(venue))>0),
  city TEXT NOT NULL CHECK(length(trim(city))>0),
  latitude_e6 INTEGER NOT NULL CHECK(latitude_e6 BETWEEN -90000000 AND 90000000),
  longitude_e6 INTEGER NOT NULL CHECK(longitude_e6 BETWEEN -180000000 AND 180000000),
  source_url TEXT NOT NULL CHECK(source_url LIKE 'https://%' AND length(source_url)<=2048),
  permission_ref TEXT NOT NULL CHECK(length(trim(permission_ref)) BETWEEN 1 AND 160),
  verified_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK(expires_at>verified_at)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_locations_bbox ON workspace_catalog_locations(latitude_e6,longitude_e6,event_id);
