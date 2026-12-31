-- Operator only, after 0009. No runtime writes or access to approval notes.
GRANT SELECT (event_id,venue,city,latitude_e6,longitude_e6,source_url,verified_at,expires_at)
  ON public.workspace_catalog_locations TO eventlink_runtime;
