-- Sprint 4 / EventLink AI: additive PostgreSQL-only notification infrastructure.
-- Run ONLY on an approved isolated branch first, with a direct migration connection.
-- Existing workspace_watches, workspace_watch_changes and workspace_notifications
-- remain the canonical event watch, change and in-app inbox tables.
-- External delivery is NOT enabled by this migration.
CREATE TABLE IF NOT EXISTS public.workspace_artist_subscriptions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES public.workspace_sessions(id) ON DELETE CASCADE,
  artist_key TEXT NOT NULL CHECK (length(artist_key) BETWEEN 1 AND 160),
  artist_name TEXT NOT NULL CHECK (length(artist_name) BETWEEN 1 AND 200),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  notify_status INTEGER NOT NULL DEFAULT 1 CHECK (notify_status IN (0,1)),
  notify_release INTEGER NOT NULL DEFAULT 1 CHECK (notify_release IN (0,1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT workspace_artist_subscriptions_owner_key UNIQUE(owner_id,artist_key),
  CONSTRAINT workspace_artist_subscriptions_preference CHECK (notify_status=1 OR notify_release=1)
);
CREATE INDEX IF NOT EXISTS workspace_artist_subscriptions_owner
  ON public.workspace_artist_subscriptions(owner_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS workspace_artist_subscriptions_artist
  ON public.workspace_artist_subscriptions(artist_key,enabled);

-- Per-owner external-channel consent; defaults deny all external deliveries.
-- Existing workspace_watches.notify_status/notify_release control in-app alerts.
CREATE TABLE IF NOT EXISTS public.workspace_notification_delivery_preferences (
  owner_id TEXT PRIMARY KEY REFERENCES public.workspace_sessions(id) ON DELETE CASCADE,
  email_enabled INTEGER NOT NULL DEFAULT 0 CHECK (email_enabled IN (0,1)),
  push_enabled INTEGER NOT NULL DEFAULT 0 CHECK (push_enabled IN (0,1)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Queue relates to EXISTING in-app inbox IDs: no parallel inbox.
-- Deliberately no external delivery destination or credentials stored here.
-- No row is enqueued automatically; dispatch needs separate opt-in, vetted sender.
CREATE TABLE IF NOT EXISTS public.workspace_notification_outbox (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES public.workspace_notifications(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email','push')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','leased','sent','dead')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lease_token TEXT,
  leased_until TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT workspace_notification_outbox_dedupe UNIQUE(notification_id,channel),
  CONSTRAINT workspace_notification_outbox_lease_consistency CHECK (
    (status='leased' AND lease_token IS NOT NULL AND leased_until IS NOT NULL)
    OR (status<>'leased' AND lease_token IS NULL AND leased_until IS NULL)
  ),
  CONSTRAINT workspace_notification_outbox_sent_consistency CHECK
    ((status='sent') = (sent_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS workspace_notification_outbox_due
  ON public.workspace_notification_outbox(available_at,id)
  WHERE status IN ('pending','leased');
CREATE INDEX IF NOT EXISTS workspace_notification_outbox_notification
  ON public.workspace_notification_outbox(notification_id);

-- Attempt records represent a worker claim; only that lease may complete them.
-- Row deletion follows parent inbox erasure, including session expiry.
CREATE TABLE IF NOT EXISTS public.workspace_notification_attempts (
  id TEXT PRIMARY KEY,
  outbox_id TEXT NOT NULL REFERENCES public.workspace_notification_outbox(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  lease_token TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  outcome TEXT NOT NULL DEFAULT 'claimed'
    CHECK (outcome IN ('claimed','sent','retry','dead','lease_expired')),
  error_code TEXT,
  CONSTRAINT workspace_notification_attempts_unique UNIQUE(outbox_id,attempt_number),
  CONSTRAINT workspace_notification_attempts_result CHECK (
    (outcome='claimed' AND completed_at IS NULL)
    OR (outcome<>'claimed' AND completed_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS workspace_notification_attempts_outbox
  ON public.workspace_notification_attempts(outbox_id,started_at DESC);
