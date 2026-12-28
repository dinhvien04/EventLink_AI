-- Additive extension of the ONE canonical inbox; existing legacy rows and
-- trigger remain intact. Apply 0001..0003 first. PostgreSQL 17.
-- No production activation, grants, external sends or automatic backfill.
CREATE TABLE IF NOT EXISTS public.workspace_smart_notification_preferences (
  owner_id TEXT NOT NULL REFERENCES public.workspace_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('ARTIST_CONCERT_NEW','SALE_UPCOMING','SALE_OPEN','PRICE_CHANGED',
    'CONCERT_RESCHEDULED','CONCERT_POSTPONED','CONCERT_CANCELLED','TICKET_SOLD_OUT','TICKET_REOPENED')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  requested_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY(owner_id,kind)
);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_smart_preferences_eligible
  ON public.workspace_smart_notification_preferences(kind,owner_id) WHERE enabled=1;
-- workspace-statement
-- A legacy infrastructure subscription is NOT smart consent. Explicit smart
-- follow writes set both timestamps; old rows remain untouched and ineligible.
ALTER TABLE public.workspace_artist_subscriptions
  ALTER COLUMN enabled SET DEFAULT 0,
  ADD COLUMN IF NOT EXISTS smart_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS smart_updated_at TIMESTAMPTZ;
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_artist_smart_eligible
  ON public.workspace_artist_subscriptions(artist_key,owner_id)
  WHERE enabled=1 AND smart_updated_at IS NOT NULL;
-- workspace-statement
-- Preserve legacy watch/change FKs, uniqueness and trigger. Only smart rows
-- may omit these columns, as enforced by the disjoint shape constraint below.
ALTER TABLE public.workspace_notifications
  ALTER COLUMN watch_id DROP NOT NULL,
  ALTER COLUMN change_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS smart_owner_id TEXT REFERENCES public.workspace_sessions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS smart_candidate_key TEXT,
  ADD COLUMN IF NOT EXISTS smart_watch_id TEXT,
  ADD COLUMN IF NOT EXISTS smart_kind TEXT,
  ADD COLUMN IF NOT EXISTS smart_event_id TEXT,
  ADD COLUMN IF NOT EXISTS smart_offer_id TEXT,
  ADD COLUMN IF NOT EXISTS smart_artist_name TEXT,
  ADD COLUMN IF NOT EXISTS smart_title TEXT,
  ADD COLUMN IF NOT EXISTS smart_old_value TEXT,
  ADD COLUMN IF NOT EXISTS smart_new_value TEXT,
  ADD COLUMN IF NOT EXISTS smart_observed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS smart_evidence_json TEXT;
-- workspace-statement
CREATE UNIQUE INDEX IF NOT EXISTS workspace_watches_owner_id_unique
  ON public.workspace_watches(owner_id,id);
-- workspace-statement
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.workspace_artist_subscriptions'::regclass
      AND conname='workspace_artist_smart_consent_pair') THEN
    ALTER TABLE public.workspace_artist_subscriptions ADD CONSTRAINT workspace_artist_smart_consent_pair
      CHECK ((smart_requested_at IS NULL) = (smart_updated_at IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.workspace_notifications'::regclass
      AND conname='workspace_notification_smart_watch_owner') THEN
    ALTER TABLE public.workspace_notifications ADD CONSTRAINT workspace_notification_smart_watch_owner
      FOREIGN KEY(smart_owner_id,smart_watch_id) REFERENCES public.workspace_watches(owner_id,id)
      ON DELETE SET NULL (smart_watch_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.workspace_notifications'::regclass
      AND conname='workspace_notification_legacy_or_smart') THEN
    ALTER TABLE public.workspace_notifications ADD CONSTRAINT workspace_notification_legacy_or_smart CHECK (
      (watch_id IS NOT NULL AND change_id IS NOT NULL AND smart_owner_id IS NULL
        AND smart_candidate_key IS NULL AND smart_watch_id IS NULL AND smart_kind IS NULL
        AND smart_event_id IS NULL AND smart_offer_id IS NULL AND smart_artist_name IS NULL
        AND smart_title IS NULL AND smart_old_value IS NULL AND smart_new_value IS NULL
        AND smart_observed_at IS NULL AND smart_evidence_json IS NULL)
      OR
      (watch_id IS NULL AND change_id IS NULL AND smart_owner_id IS NOT NULL
        AND smart_candidate_key IS NOT NULL AND smart_candidate_key ~ '^[a-f0-9]{64}$'
        AND smart_kind IS NOT NULL AND smart_kind IN ('ARTIST_CONCERT_NEW','SALE_UPCOMING','SALE_OPEN','PRICE_CHANGED',
          'CONCERT_RESCHEDULED','CONCERT_POSTPONED','CONCERT_CANCELLED','TICKET_SOLD_OUT','TICKET_REOPENED')
        AND smart_event_id IS NOT NULL AND smart_title IS NOT NULL AND smart_new_value IS NOT NULL
        AND smart_observed_at IS NOT NULL AND smart_evidence_json IS NOT NULL
        AND jsonb_typeof(smart_evidence_json::jsonb)='array'
        AND jsonb_array_length(smart_evidence_json::jsonb) BETWEEN 1 AND 40
        AND ((smart_kind='ARTIST_CONCERT_NEW' AND smart_artist_name IS NOT NULL AND smart_watch_id IS NULL AND smart_offer_id IS NULL)
          OR (smart_kind<>'ARTIST_CONCERT_NEW' AND smart_artist_name IS NULL)))
    );
  END IF;
END
$migration$;
-- workspace-statement
CREATE UNIQUE INDEX IF NOT EXISTS workspace_notifications_smart_dedupe
  ON public.workspace_notifications(smart_owner_id,smart_candidate_key);
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_notifications_smart_inbox
  ON public.workspace_notifications(smart_owner_id,created_at DESC,id)
  WHERE smart_owner_id IS NOT NULL;
-- workspace-statement
CREATE INDEX IF NOT EXISTS workspace_notifications_smart_unread
  ON public.workspace_notifications(smart_owner_id) WHERE smart_owner_id IS NOT NULL AND read_at IS NULL;
