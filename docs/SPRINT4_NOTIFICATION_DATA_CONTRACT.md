# Sprint 4 — Concert notification infrastructure data contract

**Cross-branch integration:** Agent A/Tech Lead 2's draft PR #24 (`feat/sprint4-smart-notifications`) defines `SmartNotificationStore`, nine kind-level preferences and a normalized Vietnamese artist key. PR #23 from Agent B is also separate. Do NOT merge this repository alone as a completed smart notification system. The in-app SmartNotificationStore adapter, per-kind consent and persistent smart candidate inbox are not implemented here; PR #24 currently falls back to legacy mode until the Lead integrates them. Avoid altering PR #24's UI/route/detector files in this branch.\n\n**Source baseline:** `main` 6df156b85edd6ab97629e4200f6f9237281a7b90 (2026-12-28).
**Owner:** DB/backend; review by Agent B and Tech Lead 2 before enabling delivery.
**Scope:** PostgreSQL-only additive `migrations/neon/0003_notification_infra.sql`, `src/server/watchlist/delivery-repository.ts`.
**Deployment:** NO production migration, sender, cron, Cloudflare, collector or UI modification in this PR.

## Canonical ownership, no duplicate event or inbox

| Capability | Canonical relation / contract | Ownership |
| --- | --- | --- |
| Event/concert data | `workspace_events`, `workspace_concert_meta`, `workspace_offers`, `workspace_evidence` | Existing catalog + Agent B trusted collector |
| Concert/offer subscriptions | `workspace_watch_targets` + `workspace_watches` | Existing watchlist, server-side consent |
| Watch options | `workspace_watches.notify_status`, `notify_release`, `enabled` | Existing watchlist |
| Artist subscriptions | `workspace_artist_subscriptions` (new) | Server-only repository; identity from verified B metadata |
| In-app notification | `workspace_watch_changes` trigger → `workspace_notifications` | Existing fan-out, UNIQUE(watch_id,change_id) |
| Read state | `workspace_notifications.read_at` | Existing owner-scoped mark-read |
| External delivery preference | `workspace_notification_delivery_preferences` (new) | Default disabled; explicit per-owner opt-in required |
| Delivery queue | `workspace_notification_outbox` (new) | UNIQUE(notification_id,channel); server-only, no automatic enqueue |
| Delivery processing history | `workspace_notification_attempts` (new) | UNIQUE(outbox_id,attempt_number) |

**Important:** Artist subscriptions do not automatically create concert watches. B and Lead must separately approve a safe mapping from **verified** `workspace_concert_meta.artist_names_json` to the stable `artistKey`; current metadata is names-only and no normalized artist ID is available. Never infer artist identity by fuzzy matching or create notifications from unsourced strings. Existing per-event watch API stays unchanged.

## Agent B → database contract (proposed, explicit review required)

1. Persist only sourced concert events using the existing canonical write path. No new collector or auto-fan-out code is provided in this sprint.
2. The proposed `artistKey` is a stable, case-normalized, verified identifier (max 160 characters) owned by the agreed artist identity mapping; `artistName` is sourced display text (max 200 characters). Both must be authoritative and matched to the exact event evidence; no inferred relationships.
3. For event/offer monitoring, continue existing `eventId` and optional `offerId`; `status` remains the canonical ticket-status enum and `releaseAt` is accepted only from explicit authoritative release evidence. Absence of item is not SOLD_OUT.
4. Deliver deduplicated `workspace_watch_changes` to existing trigger; do not duplicate/change the inbox. Consent is obtained from the authenticated session in the existing watchlist controller.
5. Agent B must confirm the identity key format and provenance rule **before** enabling artist subscription creation or matching. Until then the new artist table is inert.

## Repository contract (Postgres only)

- `upsertArtistSubscription(db, ownerId, {artistKey,artistName,enabled?,notifyStatus?,notifyRelease?}, now?)`: validates input, session alive, upserts UNIQUE(owner_id,artist_key), defaults enabled=false unless explicitly true and returns owner-scoped subscription.
- `listArtistSubscriptions(db, ownerId)`: bounded 50; requires active owner session.
- `setDeliveryPreferences(db, ownerId, {emailEnabled,pushEnabled}, now?)`: explicit boolean consent, server session; defaults false. Only changing preferences does **not** enqueue or send.
- `enqueueDelivery(db, ownerId, notificationId, channel, now?)`: opt-in only for existing owner-scoped inbox row and enabled watch. Idempotent per (notification_id, channel); rejects retroactive sends when the inbox item predates the latest explicit channel opt-in (n.created_at < p.updated_at); returns existing or inserted row, null on ineligible item. Never takes recipient address, token or provider payload.
- `claimDelivery(db, now?, leaseSeconds=60)`: atomic one-row PostgreSQL `FOR UPDATE OF o SKIP LOCKED` claim, 10–900s bound, active session, watch, opt-in channel and non-retroactive consent timestamp checked **again** at claim. Returns `{id,notificationId,channel,leaseToken,attemptNumber,leaseUntil}` or null; creates one attempt record. Expired leased rows are reclaimable, prior attempt marked lease_expired.
- `finishDelivery(db, claim, 'sent'|'retry', now?, errorCode?)`: fencing-token, matching attempt and lease expiry required. 'sent' indicates sender acknowledgement, **not confirmed human delivery**. Retry uses exponential backoff 60s, 120s, 240s … max 24h; at max attempts moves to dead.
- `reapExhaustedDeliveries(db, now?)`: marks up to 50 expired final attempts dead without an additional send.

**Worker/sender is deliberately not included.** Before implementing it, require documented provider credentials/consent, explicit opted-in delivery destination (not stored here), security review and owner approval. Sender must re-read opt-in immediately before calling the provider, and perform no provider call if revoked. Delivery is at-least-once in an external crash window; **exactly-once delivery cannot be claimed** without downstream idempotency. Persisted queue deduplication alone does not prevent a provider from accepting a message and timing out before DB acknowledgement.

## Transaction and security expectations

- All repository inputs must be server-side validated; never accept ownerId from model/browser. SQL values use bound parameters in existing `WorkspaceDb`.
- Claims are single atomic statements with SKIP LOCKED + lease/fencing token; no external request while holding a database lock. Concurrent claim attempts must not duplicate a leased row.
- Repeated event updates must use existing watch-change/idempotency rules. Outbox uniqueness prevents a second queued delivery for the same inbox notification/channel, including after sent/dead.
- Retry and receipt history are bounded, not external telemetry. Errors should be sanitized codes rather than raw secrets/provider payloads.
- Existing `workspace_notifications.read_at` stays authoritative; the outbox does not change read state.
- Session deletion and expired-session maintenance cascade into artist subscriptions, preferences, inbox, outbox and attempt history via existing foreign keys. Do not store destination email, personal profile, purchase info or source credentials in queue records.

## Runtime role / PR #18 coordination

PR #18 is a **draft** for manual, least-privilege `eventlink_runtime` `NOLOGIN` grants on the previous 14 tables. Its candidate role SQL is **not a schema migration**, is not applied by this PR, and does not include the new tables. Tech Lead 2 must amend the reviewed grants before enabling this new repository, using principle-of-least-privilege operations:

- Artist subscriptions: SELECT, INSERT, UPDATE (never arbitrary cross-owner reads).
- Delivery preferences: SELECT, INSERT, UPDATE.
- Outbox: SELECT, INSERT, UPDATE for claim/retry/sent/dead; DELETE only via parent FK cascade under database ownership.
- Attempts: SELECT, INSERT, UPDATE.
- No CREATE/ALTER/DROP grants, source registry registration, sender secrets, runtime role creation or privilege change on production.

The existing database owner role's real runtime identity and deployment URL/secret remain **unverified**; no production grant changes permitted.

## Migration / validation / release

- PostgreSQL migration: 9 statements, 4 new tables, 5 additional indexes (plus auto UNIQUE/PK indexes), no existing table alteration or destructive SQL.
- Tested with Neon temporary branch `sprint4-notification-infra-test` (project EventLink AI), cloned from main. `0003` applied transactionally and reapplied idempotently; synthetic session/event/watch/change triggered one existing inbox notification, one queued external delivery, test artist subscription and preference.
- Confirmed PostgreSQL claim with CTE + `SKIP LOCKED`, lease and retry acknowledgement against the isolated branch. Synthetic-only data; NOT production signal. Concurrent worker contention and full runtime/send acceptance still require CI and isolated integration tests.
- No migration was applied to `Neon/main`. Do not migrate production without separate authorization and a rollback plan. A rollback should disable workers and leave additive tables in place for review, not drop persisted data.
- Re-run `npm run lint`, `npm run typecheck`, all Node tests, `npm run build`, and PR browser CI on the exact head SHA; inspect green checks before declaring success. Local git clone was blocked by DNS in this execution environment, so CI is the authoritative build gate.

## Remaining risks / decisions for Agent B and Tech Lead 2

1. **PR #24 integration blocker**: its nine per-kind preferences, smart in-app inbox and `SmartNotificationStore` are not yet backed by this PR. No adapter registration is claimed; Lead must coordinate the exact schema and implementation before smart mode activation.\n2. **Artist identity**: verified stable `artistKey`, evidence provenance, aliases and matching across sources must be agreed. No auto-matching yet.
3. **Delivery activation**: no sender, recipient storage, provider idempotency contract or user-facing opt-in UI. All external channels remain off.
4. **Neon-specific**: D1/SQLite does not have this new schema; calling the new repository with D1 throws explicitly. Lead decides portability if required.
5. **Isolation**: session capability owner predicates and runtime grants are essential; owner DB role is powerful. PR #18 is blocked separately.
6. **CI and load**: repeat local/build checks and contention tests under a real runtime before claiming concurrency production readiness.
7. **Plan/limits**: avoid automatic queue fill, backfills and scheduled sends until source permissions, provider quotas and privacy checks are approved.

**Do not merge this PR automatically.**
