# Workspace / persistence integration (agent C)

Scope: D1 migration, repository/access policy, planner, impact meter, watch scheduler,
in-app notifications, API routes and workspace tests. This is implementation, not a
claim of live D1, provider verification, external notification delivery or deployment.

## Shared contract and storage

- Canonical wire types: `src/contracts/eventlink.ts` and `docs/API_CONTRACT.md`. No
  edits to A's root config/contract or B's search/events files.
- Apply `migrations/0001_workspace.sql` once on the lead's D1 database. Table names
  are workspace-prefixed to avoid collisions. D1 binding adapter `fromD1(env.DB)`
  and `configureWorkspaceDb(db)` are exported from `src/server/db/client.ts`.
- For a Vercel server runtime, set server-only `CLOUDFLARE_ACCOUNT_ID`,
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
   number of events **server-side**. Never call with untrusted request JSON or
   AI-generated facts. B remains responsible for evidence truth, source ownership,
   deduplication, SSRF protections and provider quotas. This repository checks
   references and authorized/fresh provenance defensively; it cannot verify
   a human-written claim by itself. IDs must be stable, bounded strings matching
   `[\\w.:@-]+`; use canonical D1-safe hashes for URLs. Event fields come from
   the shared Event type. Evidence uses UTC ISO datetime, small excerpts and claims.
   Older ticket/evidence observations cannot overwrite newer dated ones.
   Do not expose a public catalog write route. A saved watch references a
   persisted canonical event/offer, so unpersisted event references return 404.
   B's existing live search routes and lead's AI tools must connect ingestion
   for this flow to work. Catalog ingestion has its own shared daily budget;
   handle quota failure without claiming persistence.
2. Lead schedules `runWatchScheduler(db, verifier, options)` from
   `src/server/watchlist/scheduler.ts` (e.g. hourly Worker Cron; no public endpoint).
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
4. Lead deploys/configures secrets and runs remote D1/real provider E2E;
   no external resources created by C. No third-party routing/fare APIs are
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
  and session quota. Clears cookie. Public catalog and shared event-level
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
  SQL caps are global to the D1 database; per-instance guard is not a global
  DDoS defense. Do not increase before checking deployed account free quotas.
- Scheduler leases, target deduplication, atomic change/inbox fanout, 4 checks
  per invocation, <=32 verification reservations/day globally, normally 6h
  between checks, 2h near release (target release with at least 30m spacing),
  conservative backoff up to 24h and no direct provider calls. A reservation
  is not equivalent to a single provider API credit; B/lead must enforce
  shared provider budgets (including request retries and fallback). Turn on
  only after quotas are integrated. No aggressive polling.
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
