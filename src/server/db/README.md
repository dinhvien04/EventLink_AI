# Workspace / persistence integration (agent C)

Scope: Neon Postgres and D1 migrations, repository/access policy, planner, impact meter, watch scheduler,
in-app notifications, API routes and workspace tests. This is implementation, not a
claim of live D1, provider verification, external notification delivery or deployment.

## Current readiness (2026-12-28)

See [dated C handoff](HANDOFF_2026-12-28.md) for the metadata comparison,
isolated real Neon checks, erasure regression, B controller integration,
privilege checklist and Lead deployment gates. Production configuration and
cron remain Lead-owned.

## Shared contract and storage

### Neon (primary for the new deployment)

- Apply `migrations/neon/0001_workspace.sql` to PostgreSQL 17 (not the D1
  migration). It is an additive, repeatable initial schema, including
  foreign keys, indexes, bigint minor-unit money, timestamptz and an atomic
  notification fan-out trigger. The `-- workspace-statement` delimiters support
  non-interactive HTTP transaction migrations without splitting PL/pgSQL bodies.
  Test migration on a disposable branch first; use a direct Neon connection
  for administrative migrations (e.g. `psql -v ON_ERROR_STOP=1 "$DATABASE_URL_UNPOOLED" -f migrations/neon/0001_workspace.sql`).
- Configure server-only `DATABASE_URL` (Neon pooled connection string with
  SSL). Never prefix it with NEXT_PUBLIC_, print it, commit it or pass it
  to browser/model code. `WORKSPACE_DB_PROVIDER=neon` makes Neon explicit.
  If unset, Neon is selected when DATABASE_URL is available; otherwise D1
  is selected. A configured Neon failure never silently falls back to D1.
- The pinned official @neondatabase/serverless HTTP driver supports atomic
  batches. Reads use a single round trip or repeatable-read batch; standalone
  atomic changes use read committed, and business-invariant write batches use
  serializable transactions. Only known rolled-back serialization/deadlock
  failures are retried (twice maximum). No retries of ambiguous network errors.
  SQL values stay parameterized; bigint and timestamps map to the shared
  numeric and ISO-string wire contracts. All scoped reads/writes retain
  owner predicates and quota/lease protections.
- The Neon and D1 databases are separate stores, not replicas. Select exactly
  one provider for a deployment. Switching existing deployments would require
  an explicit data migration, not a silent fallback. No live D1 data was
  imported into the new, empty Postgres database.

### D1 (supported alternative)

- Canonical wire types: `src/contracts/eventlink.ts` and `docs/architecture/API_CONTRACT.md`. No
  edits to A's shared contract or B's search/events files. The owner approved
  the minimal Neon driver dependency and matching lockfile change.
- Apply `migrations/0001_workspace.sql` once on the lead's D1 database. Table names
  are workspace-prefixed to avoid collisions. D1 binding adapter `fromD1(env.DB)`
  and `configureWorkspaceDb(db)` are exported from `src/server/db/client.ts`.
- For D1 via a Vercel server runtime, set `WORKSPACE_DB_PROVIDER=d1` and server-only `CLOUDFLARE_ACCOUNT_ID`,
  `CLOUDFLARE_D1_DATABASE_ID` and scoped `CLOUDFLARE_D1_API_TOKEN` (or existing
  `CLOUDFLARE_API_TOKEN` with the required D1 access). The REST adapter uses
  the documented D1 query and batch shapes and HTTPS only. No keys are present
  in this repository. Without configuration, persistence routes return 503.
  Manual planner arithmetic still works; it does not pretend to persist a plan.
- REST binding reference: https://developers.cloudflare.com/api/d1/methods/query/
  and Worker batch: https://developers.cloudflare.com/d1/worker-api/d1-database/.
  Live remote migrations/API calls remain lead's responsibility. Test adapter
  uses actual local SQLite schema and FK/transaction behavior; never used by routes.
- All money at API boundaries is in **major units** of the declared currency
  (VND has no decimal fraction); stored/calculated in integer minor units.
  Null = unknown. No currency conversion or assumed fares. Dates are UTC ISO
  strings. Session data is not public analytics.

## Integration required — B / lead

1. After B normalizes and verifies search/official-source results, call
   `persistCatalogEvent(db, event)` (from `src/server/db/catalog.ts`) on a bounded
   number of events **server-side**, or call
   `persistDiscoveryResult(db, response)` for up to 12 deduplicated events from
   B's trusted SearchEventsResponse. Never call with untrusted request JSON or
   AI-generated facts. B remains responsible for evidence truth, source ownership,
   deduplication, SSRF protections and provider quotas. This repository checks
   references and authorized/fresh provenance defensively; it cannot verify
   a human-written claim by itself. IDs must be stable, bounded strings matching
   `[\\w.:@-]+`; use canonical D1-safe hashes for URLs. Event fields come from
   the shared Event type. Evidence uses UTC ISO datetime, small excerpts and claims.
   Older ticket/evidence observations cannot overwrite newer dated ones.
   Do not expose a public catalog write route. A saved watch references a
   persisted canonical event/offer, so unpersisted event references return 404.
   B's existing live search routes and Lead's AI tools must call the gateway
   below for this flow to work and for provider reservations to be shared. Catalog ingestion has its own shared daily budget;
   handle quota failure without claiming persistence.
2. Lead schedules `runWatchScheduler(db, verifier, options)` from
   `src/server/watchlist/scheduler.ts` (e.g. hourly Worker Cron or the authenticated endpoint described below).
   Pass trusted B verification adapter with `{eventId,offerId,officialUrl}` and
   AbortSignal. Return B's `VerifyTicketResponse`: `status,evidence,checkedAt`.
   For category watches confirm the exact requested `offerId` in the result;
   event-level watches accept event-level evidence or B's identified sole
   offer if it matches the persisted catalog. B's Node service can be passed
   as `adaptTicketVerifier(verifyTicketAvailability)` (watchlist export).
   Optional `releaseAt` is a UTC ISO datetime **only when B has explicitly
   confirmed an official release schedule**. The adapter also decodes B's
   exact structured `ticket_status` evidence containing a unique, explicit
   future `availabilityStarts` UTC value, only for an authorized fresh
   UPCOMING_RELEASE result. No general free-text inference. If neither exists,
   the scheduler detects status changes but cannot produce a timed reminder. If B's gateway returns failure or quota exhaustion, surface it
   to the scheduler; never produce a fabricated status. The verifier must
   honor signal when supported and B's global/provider quotas, including nested
   provider retries. Current B service has its own bounded deadline but does not
   accept the signal; the C scheduler times out its wait, not the underlying B request. Call with `dailyLimit` below 32 if needed.
3. Tool schemas / executors are exported by:
   - `src/server/planner/tools.ts`: `plannerTools`, `executePlannerTool`
   - `src/server/impact/tools.ts`: `impactTools`, `executeImpactTool`
   - `src/server/watchlist/tools.ts`: `watchTools`, `executeWatchTool`.
   Register these in lead's orchestrator using its function/tool format; do
   not run persistence actions from model arguments. `monitor_ticket_release`
   only proposes an action. UI confirms with POST /api/watchlist consent:true.
   `get_watchlist` requires a trusted ownerId from `sessionFor` (never expose
   ownerId/session cookie to model). Impact comparisons are read-only; save
   actual measurements only after a direct user POST/PATCH.
4. Lead deploys/configures secrets and runs real provider E2E;
   Neon schema can be applied independently of deployment. No third-party routing/fare APIs are
   used: travel time/cost must be supplied by the user or stay unknown.
   Planner `id` is a correlation ID for optional ImpactInput.planId, **not**
   a persisted itinerary. Alternative events come from the persisted catalog
   (same city/category, seven-day radius of event date, up to five candidates);
   price must have a dated authorized ticket_offer/free_admission evidence (price estimates at most six hours old; current ticket status remains separate). A candidate in a different venue
   is labeled ticket-only fit, never assumed all-in affordable. Assumptions
   for same-venue transport/extras are explicitly marked as estimates.

## HTTP additions (additive only)

- `GET /api/watchlist` -> shared `{watches}` plus `notifications`. Watch record
  preserves v1 fields, adds offerId, preferences, last attempt, latest
  trustworthy releaseAt (or null), lastAnnouncedReleaseAt, last known status,
  last error, in-app channel. POST consumes v1 fields with optional offerId,
  notifyStatus and notifyRelease (default true). PATCH accepts
  `{id,enabled,consent:true}`; DELETE uses query id.
- `GET /api/watchlist/notifications`, PATCH `{id}` marks a notification read.
  A notification is an **in-app stored inbox row**, not a sent email/push/SMS.
  A release reminder represents the sourced announced schedule, not proof
  tickets are actually on sale. Status older than two minutes, unavailable/conflicting status -> UNKNOWN;
  lastKnownStatus and lastCheckedAt are historical and not current inventory.
- `POST /api/planner` uses shared PlannerRequest/Response, adds budgetStatus,
  itinerary summary and evidence-linked alternatives. Use user_recorded or
  unknown for normal user costs (explicit user estimates accepted as estimated).
  Label ticket and transport costs distinctly, using ticket/registration/vé
  and travel/transport/di chuyển or equivalent; missing categories are added
  as unknown. Costs with asserted verified basis/evidence IDs from the browser
  are rejected. Round-trip travel time is supplied by the user; no live routing.
- `GET/POST/PATCH/DELETE /api/impact` follow shared wrappers and query id.
  Estimated and actual self-reported records are distinguished by basis;
  baseline minus comparison is a difference, not causal savings. Set the
  expected plan as baseline to compare with actual cost/time. Records can be
  correlated by planId. No population-level social-impact analytics.
- `DELETE /api/impact/workspace` body `{"consent":true}`: deletes all of the
  requesting session's measurements, watches, inbox notifications, session
  and session quotas (including the Lead-compatible daily assistant
  pseudonyms). Erasure bypasses ordinary request quotas, requires consent,
  never creates a new session, and clears the cookie only on success.
  Global anonymous/provider/model quotas remain intact. Public catalog and shared event-level
  observations do not contain owner identities.

## Access / quota / lifecycle

- Random 256-bit anonymous capability cookie (HTTPS __Host-, HttpOnly, Secure,
  SameSite=Lax; local HTTP dev alternative). Only SHA-256 token digest stored.
  30-day fixed expiry, no login or precise location storage. Request owner is
  derived server-side; never supplied in a body. Owner-scoped SQL, prepared
  parameter bindings, bounded JSON body, cross-origin write rejection, FK cascade.
  An installation behind a trusted proxy should confirm Request URL origin
  matches its public origin. Edge/WAF rate controls remain lead's responsibility.
- Conservative application caps: 2,500 global workspace requests/day, 300 new
  sessions/day, 100 requests/session/day, 20 watches/session, 50 subscribers
  per shared target, 100 impact records/session; additionally per-instance
  180 workspace/120 planner requests per minute. 200 trusted event ingests/day.
  SQL caps are global to the selected database; per-instance guard is not a global
  DDoS defense. Do not increase before checking deployed account free quotas.
- Scheduler core leases, target deduplication, atomic change/inbox fanout, 4 checks
  per invocation, <=32 verification reservations/day globally, normally 6h
  between checks, 2h near release (target release with at least 30m spacing),
  conservative backoff up to 24h and no direct provider calls. A reservation
  is not equivalent to a single provider API credit; B/lead must enforce
  shared provider budgets (including request retries and fallback). Turn on
  only after quotas are integrated. No aggressive polling. The production job
  wrapper below uses stricter limits than the reusable core.
- `runWatchScheduler(...,{maintenance:true})` selectively purges expired
  sessions, orphan targets, quota buckets older than 3 days, history older than
  30 days (cascades alerts). Run daily; capped per run. Session cancellation
  removes private data immediately; orphan public targets cleaned by maintenance.

## Local tests

`node --experimental-strip-types --test tests/workspace/*.test.ts`
(Node >=22.16 with node:sqlite). Also run `npm run typecheck`,
`npm run lint`, `npm test` and `npm run build`. Root npm test script currently
belongs to A; ask A/lead to include workspace glob in the shared test script.
All fixture events, prices and sources are synthetic and never loaded in production.

The unified `workspaceToolDefinitions` / `executeWorkspaceTool(name,args,context)`
exports in `src/server/db/tools.ts` match B's nested function definitions and
accept bounded JSON strings or validated objects. Context is trusted server state
(`db`, optional `ownerId` from sessionFor), not a tool argument. They are the
recommended lead integration entrypoint.

## Live Neon integration test (opt-in)

Default local test runs never contact Neon. On an isolated temporary branch,
apply the Neon migration and create this guard manually:

```sql
CREATE TABLE workspace_neon_test_guard(marker text PRIMARY KEY);
INSERT INTO workspace_neon_test_guard VALUES ('workspace-schema-test');
```

Put that branch's pooled connection string in a restricted temporary file,
then run `EVENTLINK_NEON_TEST_URL_FILE=/path/to/private-file node --experimental-strip-types --test tests/workspace/neon.integration.test.ts`.
Do not add the guard table to main or point these tests at main. The live test
exercises the database over HTTPS with synthetic events, concurrent quota and
scheduler calls, inbox fan-out, BIGINT money, owner isolation, cascade deletes
and transaction rollback. It cannot establish real ticket inventory or
delivery through an external channel. Remove the temporary branch and secret
file after testing.

## Integration handoff — Agent B and Lead (ready to wire, not deployed)

### Agent B: discovery/verify HTTP controllers

Implemented by B in `66ae9ad0638d9242d73e744efcfd4d82d9a1e010`; verified with
actual controllers on isolated Neon. The following contract remains for
maintenance. Public GET detail uses B’s safe catalog view.

Use the same configured DB for public discovery and verification. In B-owned
controllers, replace the direct service calls with the C-owned gateway, using
lazy per-request construction (do not call getWorkspaceDb at module import):

```ts
import { getWorkspaceDb } from "../db/client.ts";
import { createWorkspaceEventGateway } from "../db/event-gateway.ts";

// inside the existing validated request controller:
const gateway = createWorkspaceEventGateway(getWorkspaceDb());
const searchResult = await gateway.searchEvents(validatedSearchInput);
const verifyResult = await gateway.verifyTicketAvailability(validatedVerifyInput);
```

Choose the appropriate call for each endpoint; **do not call both per request**.
Continue to return the existing ApiResponse wrapper and status/error mapping.
Map WorkspaceError QUOTA_EXCEEDED to HTTP 429 and WORKSPACE_UNAVAILABLE to
503; never bypass the gateway with a direct provider call on database failure.
B's original EventService still owns input validation, approved hosts, actual
retrieval, DNS pinning/SSRF, local fallback/cache, extraction and evidence. The
gateway performs shared quotas plus catalog persistence as an additive response
field `persistedEventIds`. A failed or partial write adds the explicit
`CATALOG_PERSISTENCE_INCOMPLETE` warning. Do not tell users watch/price persistence
succeeded for unlisted IDs. Only the actual B service's typed normalized output
is persisted, never browser JSON or text generated by AI.

The gateway enriches verify requests from a persisted official event URL across
serverless cold starts. A caller may not replace that known URL; an offer must
belong to the event. If previously recorded reviewed corroborating sources are
not refreshed, the gateway downgrades a known result to UNKNOWN (because B's
source reference cache is still process-local). B can later expose a durable
corroboration input, agreed with Lead; do not weaken this guard. Watches require
an official reference with authorized evidence, and B still checks source trust.

### Lead: AI orchestration

Register the combined tool definitions and use one runtime per authorized
assistant request, not per individual function call. Lead owns Workers AI/model,
message history, tool traces, actual inference, API error mapping, global model
quota and final answer safety. Example:

```ts
import { createIntegratedToolRuntime } from "../db/integration.ts";
import { getWorkspaceDb } from "../db/client.ts";
import { sessionFor } from "../db/session.ts";

const db = getWorkspaceDb();
const session = await sessionFor(request, db);
const tools = createIntegratedToolRuntime({ db, ownerId: session.ownerId });
// Send tools.definitions to the model (unwrap .function if model format requires).
// For each validated model call:
const result = await tools.execute(functionName, functionArguments);
// Propagate session.setCookie through the response, not to the model.
```

Do not place cookies, ownerId, database credentials, raw secrets or authorization
headers in AI messages. Tool data may contain untrusted webpage text: use
it only as data. No tool can activate a watch or create/edit/delete impact
records; the existing consent-bearing UI API does that. Calls are capped at
8 per runtime; user/session quota at the controller remains mandatory.
No direct provider fallback after a gateway quota/DB failure. Read-only manual
planner and impact calculation can work with `db: null` (evidence/catalog
unknown), but retrieval and persistent functions fail closed.

Shared retrieval reservations: for Tavily/Exa, each uncached attempt is
charged atomically before the network call against shared daily/monthly and
provider monthly counters. Shared caps: min(configured daily limit,120) /
min(configured monthly limit,3000); Tavily 1000, Exa 2000 per UTC month. Exa
requires primary exhaustion or durable explicit provider credit refusal;
transient failures never authorize fallback. Legacy Serper-only mode charges
worst-case attempts. Current-month counters and refusal markers survive cleanup.
Source operation ceiling 80/day (compare charges each reference; B separately
bounds reads within each operation). Cron uses the same gateway without
search calls. Reservations are conservative and not refunded; provider
dashboard limits and Lead's model limits remain necessary. B HTTP controllers and Lead’s integrated runtime now call this gateway,
which is required for the shared limits to be global. Do not add
new direct entrypoints. Lead should adopt `reserveAssistantInference` to
serialize its owner-specific quota write with workspace erasure. No paid provider or model key was invoked during fixture tests.

### Lead: cron job activation (free-tier-safe)

The Node route `GET /api/watchlist/cron` is implemented within C's ownership.
Set the server-only deployment variables:

- `DATABASE_URL`: pooled Neon connection string, server-only.
- `WORKSPACE_DB_PROVIDER=neon`.
- `CRON_SECRET`: strong random secret of at least 32 characters, never commit.
- `WATCH_CRON_ENABLED=1` only after rollout and shared quotas are wired.

The route rejects disabled/missing configuration or invalid Bearer authorization
**before** any DB access. No session cookie, owner ID, query inputs, body inputs
or provider choice. It returns only aggregate job counts, including explicit
skipped/deferred/failed counts. HTTP 200 means the job executed/was skipped,
not that inventory was verified, notifications delivered externally, or all
targets checked. It has a global hourly invocation reservation, daily
maintenance once, max 1 due target per run, <=16 checks/day, target lease
deduplication and a 15s wait for B (B's own bounded deadline still applies).
Recovery from source-quota exhaustion is deferred with no success alert.

On Vercel Hobby, Lead may register a daily UTC cron schedule in its owned
`vercel.json`, e.g. `0 1 * * *` (08:00 Vietnam):

```json
{"crons":[{"path":"/api/watchlist/cron","schedule":"0 1 * * *"}]}
```

Vercel's Cron Jobs send GET with `Authorization: Bearer <CRON_SECRET>`; Hobby
cannot run more than daily, so this is **not a real-time release alert**.
For more frequent checks without upgrading, Lead can use a separately
configured approved Worker scheduler to call the same endpoint with secret
authorization; do not publicly expose the secret or parallelize unbounded
calls. The server also exports `runWorkspaceWatchJob(db)` for a compatible
trusted Node scheduled runtime. No deployment config is edited here; schedule
activation and a production smoke test are Lead's responsibility.
Vercel docs: https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs

### Verification commands

Run full unit/fixture contract suite:
`node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`.

With the isolated guard-equipped Neon branch, run live tests serially:
`EVENTLINK_NEON_TEST_URL_FILE=/restricted/test-url node --experimental-strip-types --test --test-concurrency=1 tests/workspace/gateway-cron.test.ts tests/workspace/neon.integration.test.ts`.
They test the real Postgres service with synthetic provider/page boundaries;
they do not demonstrate Workers AI inference, live events or production cron
registration. No migration is required for quota/job changes: existing
workspace_quota table is reused.

### Sprint 4 smart notification storage (review only)
PR #25 depends on PR #24. Neon migration order adds
`migrations/neon/0003_notification_infra.sql` and `0004_smart_notifications.sql`;
use a verified isolated branch and direct URL. The smart port stays in legacy
mode unless explicitly enabled with server-only
`EVENTLINK_SMART_NOTIFICATIONS_ENABLED=1`. Do not enable it until migration,
runtime-role grants (#18 and `ops/neon/smart_notification_runtime_grants.sql`),
source provenance and post-commit processing are reviewed. No email/push
delivery is enabled. See `docs/archive/sprint-04/SPRINT4_NOTIFICATION_DATA_CONTRACT.md`.
