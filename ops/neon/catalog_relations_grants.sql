-- After 0011, only the public projections. Never grant runtime writes.
GRANT SELECT ON public.workspace_public_sessions,
                public.workspace_public_session_artists,
                public.workspace_public_session_points TO eventlink_runtime;
