-- Manual, after 0010. The worker can submit facts but cannot read or decide cases.
GRANT INSERT (revision,local_day,task_key,reason,confidence,source_url,
              permission_ref,observed_at,expires_at,facts_json)
  ON public.workspace_discovery_review TO eventlink_runtime;
