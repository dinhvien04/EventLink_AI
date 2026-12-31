-- Operator only. Purge expired evidence, including undecided cases.
-- Also run on early grant withdrawal with the revoked permission_ref.
DELETE FROM public.workspace_discovery_review WHERE expires_at <= now();
