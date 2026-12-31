# Automatic concert source collector — Agent B / Issue #11

Server-only Node.js engine for a scheduled caller. No API/route, public/model
arguments, search-provider calls, automatic scheduling, database mutations,
notifications, secrets or real source configuration are added. Lead owns the
reviewed registry, schedules, shared durable quota, idempotent storage, diffing
and reporting. Source host review alone is not proof of current inventory.

## Integration

The Round 2 implementation used PR #8 for its exact canonical URL reader
binding; that dependency is already on the Round 3 main baseline. This module
does not alter the workspace gateway, existing search/verify contracts or
normal extraction mode.

```ts
import {
  collectConcertBatch,
  concertBatchBudget,
  type ConcertSource,
  type ConcertCollectionOptions,
  type ConcertBatchResult,
} from "./collector.ts";

// Lead resolves source from server registry, never request/model JSON.
const options = { now: schedulerClock, maxPages: 4, deadlineMs: 15_000 };
const reservation = concertBatchBudget(options);
// Lead reserves reservation.maxHttpReads + applicable catalog ingest quota
// durably before calling; fail closed if quota storage or reservation fails.
const batch = await collectConcertBatch(reviewedRegistrySource, options);
// Upsert actual observations, never delete/close an event because it is absent.
```

Exact inputs:

- `ConcertSource = { id: string, url: string, kind: "listing" | "event" }`.
  Registry ID 1–80 safe identifier characters. URL must already be canonical
  HTTPS, match the reviewed organizer/authorized seller **exact host** lists
  (`EVENTLINK_OFFICIAL_ORGANIZER_HOSTS` and
  `EVENTLINK_AUTHORIZED_SELLER_HOSTS`), have no unsafe scheme, literal/private
  IP, credentials, nonstandard port, restricted path or sensitive query parameter.
  Review the specific registry source's ownership, URL and permitted access.
  Default registry has no hardcoded domains, and there is no fixture fallback.
- `ConcertCollectionOptions = { now: string, maxPages: number, deadlineMs: number,
  reader?: PageReader, trust?: TrustPolicy }`. `now` is scheduler start timestamp
  (explicit ISO timezone); page timestamps come from each actual reader response.
  The optional dependencies are trusted server injection points (fixtures or
  stricter reviewed policy), not user configuration. Default reader is the
  shared safe pinned Node reader; no protected pages or browser automation.
- `concertBatchBudget(options)` validates integer `maxPages` (1–8),
  `deadlineMs` (1–25,000). It returns `maxPages`, `deadlineMs`,
  `maxHttpReads: min(12,maxPages*4)`, `maxItems: maxPages*12`, `providerCalls:0`.
  The HTTP read cap includes robots.txt and redirect attempts; charge the full
  reserved cap, not just final successes. A single batch is sequential, with
  one shared deadline. Up to two batches in flight per process; process request
  gate respects `EVENTLINK_REQUESTS_PER_MINUTE`. These are secondary local
  bounds, not a multi-instance quota; Lead must reserve durable global quotas.

Exact output:

```ts
type ConcertBatchResult = {
  sourceId: string;
  items: {
    event: Event;
    artistNames: string[];
    onSaleAt: string | null;
    observedAt: string;
  }[];
  warnings: string[];
  complete: boolean;
  cost: {
    pagesAttempted: number;
    httpReads: number;
    maxHttpReads: number;
    providerCalls: 0;
  };
};
```

- `observedAt`: precise primary page retrieval time, in UTC; every claim has its
  own source URL and retrievedAt. `event.id` and `offer.id` use existing
  deterministic canonical ID algorithms. Exact event-ID dedup does not
  collapse different sessions/venues just because titles match. Duplicate pages
  choose direct detail before inline listing, then URL order; primary offers
  remain bound to the primary source. Conflicting or ambiguous shared category
  observations mask status/price/currency/booking/check time; unmerged
  non-overlapping offer scopes warn rather than invent combined inventory.
  Evidence is deduplicated and capped at existing catalog's 40 entries.
- `artist_names`: explicit safe structured `MusicEvent/Event.performer` names
  (named Person/MusicGroup or explicit literal; unique, up to 12, unknown/URL
  refs/instructions omitted). `ticket_sale_start`: only when all reported
  structured Offer/AggregateOffer availabilityStarts timestamps are
  precise with explicit timezones and agree; normalized to UTC. Truly omitted
  optional sale boundaries do not invalidate an explicit stock signal. A
  supplied but invalid/ambiguous boundary (including date-only or timezone-less
  values), or a reversed/zero-length sale window, makes the category UNKNOWN
  and the batch partial; common release time and sale-start evidence are
  suppressed, including when duplicate pages contain a conflicting window.
  Missing starts never imply a release time. Excerpts identify the exact
  structured claims, not an inferred artist from a title, event start time,
  countdown, press announcement or price.
- `AVAILABLE_VERIFIED` on a fresh direct detail means explicit category stock
  signal **at the recorded observation time**, not a promise it remains
  available. Do not present this as cached current inventory; verification is
  still needed before recommending action. Inline listing/feed positive and negative stock signals are
  downgraded to UNKNOWN (historical claim retained for audit).
  Never infer inventory from price, CTA, stale/unsafe data, omission or model text.
  The existing classifier distinguishes sales open, explicit inventory,
  sold out, upcoming release, ended and unknown.
- `complete=false` on source/reader/redirect failures, bounds, conflicting
  duplicates, unsafe detail URLs, stale observations, no usable concerts or
  unsupported off-page records. Partial items are still useful, with explicit
  warnings and their evidence. A complete result means a successful bounded
  traversal, **not** full or exhaustive coverage of an organizer. Empty or
  missing listing entries must NEVER be interpreted as withdrawals, sold out
  or grounds to delete/overwrite previous items. Warning codes are bounded
  and sanitized; do not expose upstream error messages or raw HTML.
  Invalid scheduler limits/clock/ID are programming errors (InputError); unknown
  registry source or blocked read returns incomplete result, not fake records.

## Adapter registration and coverage

The private `adapters` registry in collector.ts has two reusable source kinds:

- `event`: a direct reviewed event/detail page (structured Event JSON-LD,
  Event JSON feed, existing basic event-specific OpenGraph or labeled metadata).
  The ordinary classifier must identify category concert; cross-page published
  event URLs are not certified as observations of that other page.
- `listing`: one reviewed listing/JSON feed, then first-hop details discovered
  from structured Event.url, ItemList/ListItem URLs with event-detail path hints,
  or non-navigation HTML anchors under event/concert/show/su-kien/hoa-nhac
  detail paths. Canonical dedup; same origin only, no recursive follow,
  pagination, unrelated host traversal or remote JSON-LD graph dereference.
  Explicit Event.url entries with their own detail address must be fetched
  there; inline entries without a separate detail remain listing observations.
  Details are processed by the direct adapter.

New source-specific parsing should be added here with synthetic fixtures and
Lead review; never register a website by claiming authority from its HTML.
Real reader checks robots, public DNS/IP pinning, HTTPS, sensitive paths,
body size/content type, per-page timeout and redirect count. Collector supplies
exact canonical binding **before DNS/socket** for each initial and redirected
URL; distinct redirect destinations (even another reviewed URL) are rejected.
Tracking-only canonical-equivalent changes are allowed. Collector additionally
checks the returned URL, observation freshness, prompt/challenge signals and
overall deadline. No provider API keys, protected ticket/checkout access,
CAPTCHA solving, paywall bypass, JS rendering or crawler evasion.

Conservative limits: at most 12 existing extracted records per page, 32
discovered canonical links, 8 attempted pages (including listing), 12 HTTP
reads and 25 seconds per batch. Real dynamic ticket sites, pages not exposing
structured details, arbitrary link patterns, pagination, non-JSON feeds,
timezone-less sale times and legitimate changed redirects can be unsupported.
A source's explicit statements may still be incorrect; Lead must actually
review and test approved real sources before enabling automation. No deletion
semantics or cross-source real-time stock promise is introduced.

## Fixture tests

`tests/events/concert-collector.test.ts` uses synthetic concert, price, page,
artist, availability and clock data. Covers discovery, re-collection/new event,
stable IDs, changed price/status, exact metadata evidence, incomplete data,
unsafe URLs, blocked sources, exact URL binding, budgets, deadline, duplicates,
distinct sessions/venues, stale/injected content and process concurrency.
Existing CI includes this directory without workflow/config changes.

Validation 2026-12-28: base main `4b3700b9`, stacked on PR #8 head
`8740885`. Lint, typecheck and production build passed; full 103-test
regression: **98 passed, 0 failed, 5 live Neon opt-in skipped**, including
12 new collector fixture tests. Browser E2E was not rerun (server-only scope).
No production organizer/seller, paid search/model, Neon or deployment calls.
No specific real organizer has been tested or approved by this change; the
supported source shapes above must be validated by Lead before enabling.
Ticketbox MCP is a possible future reviewed provider, not an adapter in this
sprint and not permission to bulk collect its data.

## Round 3 / Issue #16 — compliant source readiness

See [source research, decision and onboarding/smoke gates](../../../docs/archive/sprint-02/AGENT_B_SOURCE_READINESS_2026-12-28.md).
The primary VNSO candidate and alternative Ticketbox MCP remain unapproved;
no live source has been registered or enabled. The documented Schema.org
EventSeries/subEvent/MusicEvent adapter accepts bounded explicit children in
JSON/JSON-LD with no parent-field inheritance or recurrence expansion.
Container pages (even when misclassified as direct detail) cannot certify
category stock. Malformed structure, date or offer conflicts are surfaced as
partial results. Existing exact URL binding and quota contracts remain intact.
Synthetic tests: `tests/events/concert-source-readiness.test.ts`.

## Sprint 4 — optional Ticketmaster Discovery pilot

See [source review and activation gate](../../../docs/archive/sprint-04/AGENT_B_SPRINT4_REAL_CONCERT_SOURCES_2026-12-28.md).
A fixed, key-authenticated Singapore music listing dispatches to the new
Discovery JSON adapter through the same collector and quota reservation.
No source is enrolled, and the opt-in flag and API key are required in
addition to a reviewed enabled registry entry. It is **disabled by default**;
no verified Vietnam coverage or persistent-access approval. One HTTP read,
up to 12 events, no pagination/redirects/retries, no stock verification.
The public contract and database schema are unchanged.

## Sprint 4 continuation — collection permission boundary

The authenticated cron composition separately requires a current operator
attestation of recurring collection rights (`EVENTLINK_CONCERT_COLLECTION_PERMISSIONS`),
not just host trust, enabled registry or an approved occurrence property. Exact
root/detail URL allowlists gate reads before the reader. A missing, expired or
malformed attestation fails closed. No approved provider or config is shipped.
The attestation is not a provider license; scope and operational compatibility
must be verified in writing. See [Vietnam source permissions and rollout gates](../../../docs/archive/sprint-04/LEAD2_SPRINT4_VIETNAM_SOURCE_PERMISSIONS_2026-12-28.md).
Distinct publisher occurrence candidates colliding on a legacy catalog event ID
are quarantined in the current collection batch; neither listing hints nor
collisions can certify a smart-notice identity.
