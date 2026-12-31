> Historical branch handoff. Runtime wiring, queue migration and flags are superseded by [integration handoff](PRINCIPAL_INTEGRATED_DISCOVERY_2026-12-28.md).

# Tech Lead 2 — nationwide discovery handoff (2026-12-28)

Base: main `24d396c056baa4d220396f5e2d0fda478dec0b3b`; PR #27 already merged. This is a separate review-only increment, not a production release.

## Implemented

- Existing event search HTTP/AI gateway finds verified canonical catalog rows first. City aliases, Vietnamese accent folding, category, date, keyword, budget and accessibility filters; capped candidates/results. Reuses the public product projection: no stale inventory/price claim, snapshot warning, no provider call on a catalog hit. Empty catalog matches fall back to the existing retrieval path. Storage failure fails closed. A hit currently does not automatically supplement partial coverage; ongoing multi-day events with a start date before the requested day are not selected.
- Existing sequential Tavily-first/Exa-after-exhaustion provider credit policy, now with atomic DB-owned automatic (600/month) and interactive (2400/month) lane caps; shared 3000/month and 120/day, 1000 Tavily and 2000 Exa. UTC quota periods; old untagged consumption counts against interactive. No key switching, no refund on ambiguous calls, no secondary fallback merely for transient error. These are internal request ceilings, not a guarantee of any provider's billing plan. Legacy Serper fixture path is not the production configuration; verify provider dashboards before enablement.
- Six durable day/category jobs (concert, culture/festivals, exhibition, sports, education, community); migration 0007; bounded lease, attempts (3), 48h expiry, dead-letter state, retry backoff, idempotent enqueue, atomic job-fenced writes. Maximum 9 claims, concurrency 3, 8s per provider retrieval and soft 42s work admission. No cron registration. Endpoint `GET /api/events/cron` requires enabled flag and long bearer secret. Existing concert collector/notification queue is retained untouched.
- Scheduled source reads and writes only for exact direct event URLs with current attestation, trusted host, and authoritative identity evidence. No arbitrary leads or listing traversal, no fabricated facts; no registered concert source overwritten. Same URL with ambiguous new canonical identity held for review. No permission manifest = no provider spend and no jobs. Manual catalog ingest remains separate from scheduled approval.

## Review-only setup

1. Apply migrations 0001–0007 to a fresh isolated Neon database; use restricted runtime role. For existing restricted roles, review `ops/neon/event_discovery_runtime_grants.sql`, do not re-create or broaden production role. Do not use an owner/admin DATABASE_URL for runtime.
2. Configure approved source manifest `EVENTLINK_EVENT_COLLECTION_PERMISSIONS` (same strict attestation shape as concert source: unique sourceId, exact canonical sourceUrl, kind event, empty detailUrls, nonempty permissionRef, scope scheduled_read_store_display_notify, canonical expiresAt). Also explicitly trust the organizer/seller host using existing source trust env. Mere public visibility, robots permission, search result or official domain is NOT consent to unattended collection/storage/redisplay.
3. Example only: `ops/vercel/nationwide-cron.example.json` maps 23:00 UTC to 06:00 ICT the next day. Do not copy it to root configuration or set `EVENTLINK_VN_DISCOVERY_ENABLED=1` before Principal approval. Hobby cron has a one-hour precision window and daily-only interval; retries need a later authorized invocation, can expire before all three attempts. Do not add a paid worker or enable production service. Verify Vercel plan/function time and provider cost dashboards.
4. Send authorized review requests only against isolated deployment + guarded Neon. SQL diagnostics:
   ```sql
   SELECT local_day,category,status,attempts,saved,last_error,available_at,expires_at
     FROM workspace_event_discovery_jobs
     WHERE status IN ('pending','leased','dead')
     ORDER BY local_day,category LIMIT 100;
   ```
   No automated admin deletes or requeue; review dead letters and retention separately. Aggregate cron logs omit URLs/keys/customer data.

## Manual factual proof and test instructions

Isolated Neon branch only: database `lead2_nationwide_verify` (not production); migrations 0001–0007 applied, 22 tables before guard. Marker `workspace_nationwide_test_guard` = `nationwide-review-only`; login `eventlink_runtime_p1_verify`. No DB secrets in repo. Verified login, insert allowed, delete on jobs denied. Guarded test `tests/workspace/nationwide-neon.integration.test.ts` verifies role/database/marker before writing; requires a protected local file containing the isolated runtime DSN via `EVENTLINK_NATIONWIDE_NEON_URL_FILE`. Run once on an unused isolated database (synthetic job day is fixed). Manual factual observation: Vietnam Expo 2027, 13–15 May 2027 at Vietnam Exposition Center, Hà Nội, VINEXAD, organizer source https://vietnamexpo.com.vn/en/general-information/ reviewed 2026-12-28; prices and ticket availability unknown. This is a manually checked test record, not recurring collection permission. Synthetic fixtures only for actual scheduled job provider and reader. Never promote fixtures or test data to production.

Local full suite command: `node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`; then lint, typecheck, production build, Playwright and audit. See PR for observed results and CI. Old tests were adjusted to test catalog hits separately from quota/no-provider misses.

## HOLD / next tasks before release

- Principal and source Agent must attest actual Vietnamese organizer URLs/feed terms. There is no verified recurring collection license/manifest yet; nationwide reach and actual paid/free provider calls have not been demonstrated. Current implementation cannot autonomously acquire new source permissions from search results. Do not scrape unknown listings. Build a curated, reviewed source onboarding and coverage measurement process.
- Extend stable organizer event IDs and change history for all categories. Current new discovery only updates identical canonical IDs; same URL/new ID held. Existing concert monitoring and durable notifications still handle registered concerts. No new nationwide schedule/price/ticket notification fan-out is implemented in this increment; do not claim it is. Reuse transactional snapshot→queue→consent checks, not a second outbox; design dedupe and reschedule mapping first.
- Add bounded terminal retention, operational dead-letter escalation, provider plan and quota rollover review, concurrency/live timeout tests, browser verification against isolated preview. Review candidate caps, date boundaries, Vietnamese provinces/aliases and coverage; improve recall for partial catalog matches without using quota unnecessarily.
- No production migration, cron, source flag, merge or production deployment by Tech Lead 2. Principal must review the PR, CI, runtime grants, and remaining blockers first.
