# Sprint 4 — Tech Lead 2 restricted runtime & integration review (2026-12-28)

## Review boundary

- Latest main at checkpoint: `07b4d1bafcac9095159b938a4c5f89fc10fc4ec0` (disabled #23 Ticketmaster pilot).
- PR #24 combined candidate: `a57fb827ea4cb788beed2f6f1b46b85acbf11326`; incorporates #25 C `9d520c1a0ed628503833be05c2ffe76dadeed278` and #26 B `166b76af6c4c80698fa9e701b7c9f7f15514808b`.
- Previous PR #18: `38c7a46a9ae4b2923968f1624241ad463d13d0fc`. This review stacks #18 on the pinned integration. Preserve original commits and do not force-push agent branches. Local candidate materialized from GitHub pinned blobs, verified 188/188 exact hashes before applying Lead-owned changes.
- No production merge/deployment/settings, migration, role or secrets changes. All feature flags remain off in runtime unless an authorized operator explicitly sets them. No source enrollment or external messaging. Agent comments in #24/#25/#26 coordinate follow-up without requesting branch rewrites.

## Consolidated runtime grant script

Apply `ops/neon/runtime_role.sql` manually, transactionally AFTER migration 0001 through 0005, only to the authorized database. It supersedes the older **review-only** `smart_notification_runtime_grants.sql` and `concert_notice_snapshot_runtime_grants.sql` proposals; do not apply those broader proposals in addition.

| Object | Allowed changes on top of SELECT |
|---|---|
| 14 legacy tables | Existing explicit insert/update/delete/column grants retained |
| smart notification preferences | INSERT; UPDATE enabled, requested_at, updated_at |
| artist subscriptions | INSERT only canonical smart fields; UPDATE consent/name/timestamps |
| concert notice snapshots | INSERT; UPDATE observation/current/previous/continuous only |
| notification delivery preferences, outbox, attempts | **No access** (external delivery remains off) |

17 readable application tables, 3 denied tables. Runtime never owns these objects; no TRUNCATE, permanent CREATE, elevated role membership, source enrollment or history rewrites. Parent session deletion cascades to private rows. PostgreSQL PUBLIC CONNECT/TEMP defaults are not modified; per-tenant isolation is in trusted server repositories, not database RLS. Do not expose runtime credentials or SQL capability to the frontend/model.

## Isolated verification

Project EventLink AI, branch `lead2-sprint4-runtime-review-20261228` (br-rough-dew-bs6c7kep, **not default**), new empty database `lead2_sprint4_verify`, owner `neondb_owner`. Parent branch copied metadata/data by Neon branch mechanism, but no copied production database was queried for test data; all writes use the newly created database confirmed empty. Agent C's branch is unaffected. Applied 0001 (24 statements), 0002 (8), 0003 (9), 0004 (10), 0005 (1), then 22 role statements and two test guard tables. Initial 0003 splitter failed on a semicolon inside a comment; rolled back, then applied successfully, no migration edits. Role is NOLOGIN. Test-only membership permits admin SET LOCAL ROLE. No separate runtime credential is provisioned or tested.

Use exclusive fresh guarded database for repeatable runtime tests. The test clears only its fixture retrieval quota bucket between suites; never share that database with users or concurrent collector runs.

```sh
EVENTLINK_NEON_TEST_URL_FILE=/restricted/isolated-url EVENTLINK_NEON_TEST_RUNTIME_ROLE=1 \
node --experimental-strip-types --test tests/workspace/runtime-role.test.ts
EVENTLINK_SMART_NEON_TEST_URL_FILE=/restricted/isolated-url \
node --experimental-strip-types --test tests/workspace/smart-neon.integration.test.ts
```

Runtime role suite uses real driver + transaction-local role switch: checks effective 17-table SELECT/deny-TRUNCATE, 3 unavailable external tables, nine actual denied SQL probes, canonical concert history and dedupe, legacy trigger and scoped read, actual collector synthetic page -> durable 0005 snapshot -> PostgreSQL smart inbox -> real controller API -> frontend response validation/read helper. Consent before observation, owner isolation, cross-origin/owner injection rejection, cancellation without offers, exact replay, source gap, erasure. The old test's offer-scoped verifier had omitted offerId: fixed the fixture (not runtime permissions or scheduler behavior).

Playwright `tests/ui/lead2-collector-inbox.spec.ts` adds continuous synthetic collector -> SQL fixture -> actual API -> mobile UI opt-in, notification, read, reload flow. It uses test-only SQLite, not the live Neon connection; existing PostgreSQL tests independently verify the real store. No invented real events or live ticket inventory.

## Release gates

1. Principal Tech Lead reviews exact integration PR/CI; do not merge or deploy automatically.
2. **Persistent handoff gap:** snapshot commit and fanout occur separately; failure/crash after snapshot can lose alerts. #24/#25 asked to propose persistent retry design; no activation before explicit reliability decision.
3. Vietnam source permission and exact individual-occurrence propertyID missing. B #26 asked to verify source authority/rights; Ticketmaster Singapore pilot is not Vietnam coverage. No live approved read.
4. Not proof of an actual separately authenticated pooled runtime login; operator must review privileges including inherited/PUBLIC, provision credentials securely, test runtime login and plan rollback before separate production approval.
5. Live sender/email/push, Cloudflare inference, production cron and billing changes not authorized/tested. Production role grant/migrations remain gated. Retain isolated branch for principal review; request explicit cleanup if desired.

See security review and #12 / integration PR for exact final testing/CI evidence. Do not treat a fixture success as verified real source ingestion, actual availability or a production launch.

## Independent local / isolated result

- Role suite: **2/2 PASS, 0 failures** (62.8s), including restricted real collector-to-inbox/API, old legacy offer-scoped scheduler fix, nine actual SQL denials.
- Existing C smart Neon suite on this combined schema: **3/3 PASS**, including 1 live opt-in + 2 fixture checks (52.8s): all nine kinds, canonical legacy row, 53-recipient parallel fanout, exact 63 unread, 30-artist cap and concurrent erasure.
- Local full Node globs: 179 total, 171 pass, 0 failures, 8 opt-in skips; above separately exercises three of those live skips (2 runtime + 1 smart). Remaining preexisting old schema-guard live tests require a separate test database/guard. npm test 26/26, lint/typecheck/build PASS. An initial Turbopack build failed because dependencies were symlinked outside the project; with local dependency copy the unchanged app built successfully.
- Local Playwright: 34 tests discovered; first launch failed because Chromium executable missing, 33 not run; obtain exact-head GitHub CI evidence before review. No browser assertion failures claimed from missing binary.
- npm audit production dependencies: 0 reported advisories, exit 0. Targeted security results in companion review.

> **P1 follow-up:** see [current handoff](LEAD2_SPRINT4_P1_HANDOFF_2026-12-28.md) for 0006, actual pooled login, and current HOLD gates. The above is historical.
