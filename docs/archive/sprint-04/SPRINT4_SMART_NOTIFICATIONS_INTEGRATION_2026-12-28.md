# Sprint 4 — Notification Center integration candidate / PR #24

## Scope and branch coordination

This integration uses latest main `07b4d1bafcac9095159b938a4c5f89fc10fc4ec0`,
Agent C's exact #25 head `9d520c1a0ed628503833be05c2ffe76dadeed278`
and B's #26 head `166b76af6c4c80698fa9e701b7c9f7f15514808b`.
C's #25 is stacked on the previous #24 head and now supplies the canonical
Neon implementation. The combined draft #24 includes the dependency commits
for integrated review; do not merge any PR independently or deploy.
See [C data contract](SPRINT4_NOTIFICATION_DATA_CONTRACT.md) and
[B identity contract](../sprint-03/AGENT_B_VIETNAM_SOURCE_NOTIFICATION_IDENTITY_2026-12-28.md).
The initial store proposal in [PR #25 comment](https://github.com/dinhvien04/EventLink_AI/pull/25#issuecomment-8148373426)
is superseded by C's committed canonical schema and adapter. No duplicate
runtime inbox, alternate migration 0004, or mock fallback.

## Shared SmartNotificationStore contract

- Exact #24 port implemented by C's `createNeonSmartNotificationStore`.
  One canonical `workspace_notifications` table (legacy + smart rows);
  C's 0003/0004 and grant proposal are unchanged. Source observations and
  external delivery queue stay separate. Runtime requires PostgreSQL and
  `EVENTLINK_SMART_NOTIFICATIONS_ENABLED=1`; otherwise legacy only.
- All 9 preferences default off. Explicit consent and effective database
  time; no old preference or artist row becomes opted in. Exact
  NFC/whitespace/Vietnamese case key, accent preserving; name filters do not
  distinguish homonymous artists. 30 stored artist filters max; revoke
  tombstone, no stale re-opt-in. No external communication.
- Owner-bound active session, exact watch/offer or artist consent before
  observedAt, lock/recheck within C's serializable enqueue, unique
  owner+candidate key; 50 per page, 10 pages, retryable bounded fanout.
  Unified newest 50, exact unread, confirmed idempotent same-owner receipt.
  Parent workspace erasure cascades. No claim of guaranteed delivery.
- Notification GET/PATCH require existing active capability (stale cookie
  never creates a workspace); POST validates explicit start consent before
  session creation. Strict response validation and UI source-gated language,
  mobile dialog, keyboard focus and bilingual labels.

## Verified post-commit bridge (default disabled)

`runConcertSync` calls the bridge only after a singleton complete direct
event observation commits catalog, metadata and history under the source
lease. The source must be a reviewed direct event, not a listing. Both the
smart-store flag and exact server-only `EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS`
JSON array of `{sourceId, sourceUrl, propertyId}` are required. Absent,
malformed or ambiguous approvals fail closed. No approvals supplied here.
B's `verifiedNoticeIdentity` validates exact direct provenance, trusted
canonical HTTPS URL, PropertyValue evidence (propertyID+value), event
identity, and lifecycle before deriving a stable occurrence key; only
verified offer identities may trigger offer notices. Cancellation and
postponement can be verified without offers. No inferred reschedules.
Ticketmaster listing pilot and unapproved Vietnam sources do not qualify.

Additive `migrations/neon/0005_concert_notice_snapshots.sql` stores current
and immediate previous non-personal source snapshots. Exact durable evidence,
offer observations, source and lease checked before detector invocation.
Invalid/missing/partial observations invalidate continuity; unknown or
ambiguous evidence never means sold out. Existing catalog rows do not
become new concert alerts on activation. Scope is one directly reviewed
source per occurrence; cross-source entity resolution is not supported.

Snapshot write and notification fanout are separate committed operations.
Crash/timeout can omit alerts; exact fresh replay is idempotent, but there
is no persistent candidate retry worker. No expired backfill or guaranteed
delivery. This is a review gate, not permission to activate scheduling.

## Review / acceptance

- C's 0003/0004 already reviewed in #25; C reports isolated Neon validation
  there. This execution has only GitHub/local access, not the private
  isolated Neon URL file. C's real Neon test remains in the tree:
  `EVENTLINK_SMART_NEON_TEST_URL_FILE=/restricted/test-url node --experimental-strip-types --test tests/workspace/smart-neon.integration.test.ts`.
  It requires the guarded isolated branch. Never use production DATABASE_URL.
- 0005 and review-only `ops/neon/concert_notice_snapshot_runtime_grants.sql`
  require Lead/C review and isolated Neon test under least-privilege #18 role.
  No migration/grants applied or secrets accessed here.
- Local API and browser fixtures use real SQLite SQL through an explicitly
  injected **test-only** repository; fixture schema/adapter are under tests,
  not an alternate runtime store or proof of PostgreSQL concurrency. C's
  canonical Neon integration test independently covers that production adapter.
  Local collector fixture validates actual committed sync, artist alert,
  no-offer cancellation, partial-source invalidation, nine kinds, consent,
  owner/read isolation, exact matching, replay and erasure. No live data fabricated.
- Source-use permission and propertyID semantics, independent C/Lead review
  of cross-PR producer, isolated Neon 0005, runtime grants, approved source
  smoke, and retry durability remain release gates. Keep #12 open and draft
  #24/#25/#26 unmerged; no deployment or production activation.
