> Historical branch handoff. Runtime wiring, queue migration and flags are superseded by [integration handoff](PRINCIPAL_INTEGRATED_DISCOVERY_2026-12-28.md).

# Agent C → Tech Lead 2: database-first event catalog (2026-12-28)

## Scope / deployment boundary

Baseline: main `24d396c`. Reuse workspace_events, workspace_evidence, workspace_offers,
workspace_concert_sources, workspace_concert_meta and workspace_concert_observations
from 0001–0002; no duplicate event catalog, no changes to notifications or cron.
Migration `migrations/neon/0007_event_catalog.sql` is additive and independent of 0003–0006.
**No production migration, environment change, source enrollment or real-event import has been performed.**
`EVENTLINK_CATALOG_DB_FIRST_ENABLED=0` remains the safe default; only Lead may enable
after migration and validation of reviewed source hosts and real data.

## Database / search

- Immutable Unicode Vietnamese accent folding (including đ) and token-prefix PostgreSQL
  FTS with simple dictionary; no extension, paid service, vectors or embeddings. GIN on
  title/organizer/city/venue and structured artist names; folded-city/date B-tree, start/id,
  identity evidence and bounded evidence history indexes. City aliases include Hà Nội,
  Sài Gòn/TP HCM, Đà Nẵng and other supported Vietnamese cities.
- Civil date filters use VN UTC+07, default current/upcoming plus unknown time; no invented
  time. Category, city, keyword, verified current price range in VND or explicit free price;
  evidence-backed unknowns never count as free or within budget. Generic concert terms
  target concert category, names use prefix tokens; no semantic/fuzzy claims.
- Keyset pagination (start ascending NULLS LAST, id), 1–20 candidates; two batched Neon
  requests per populated page; max 20 offers and 100 evidence entries/event, no N+1.
  Pages can be sparse if current trust or freshness filters reject a candidate; follow
  nextCursor even if events is empty. No exact total-count scan. Changing inputs starts a
  new pagination sequence. Actual planner depends on distribution; no latency/SLA claim.
- Identity evidence from canonical primary URL, currently reviewed HTTPS host, and
  nonfuture observation are mandatory. Listing-only evidence and unreviewed sources
  never become confirmed catalog results. Revoked host excluded. Booking links require
  reviewed source and matching evidence. Historical snapshot always reports current
  ticket status UNKNOWN; fresh evidence-backed prices only (6h). No live inventory claim.
- API and AI gateway use catalog first when enabled. Hits consume **zero** Tavily/Exa and
  source-read quotas. Misses go through existing B quota gateway (Tavily first 1,000;
  Exa only under existing fallback policy, 2,000; total 3,000/month). No provider is
  called outside that gateway. Provider outage or exhausted quota with empty catalog
  produces honest empty catalog response and localized warning; actual database error
  remains failure. Verify/compare still require live fresh evidence. A snapshot does not
  trigger watch notifications. No production policy changes.

## Additive API contract (A/B)

`GET /api/catalog/events?keyword=...&city=...&dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD&categories=concert&freeOnly=false&maxBudget=500000&locale=vi&limit=12&cursor=...`

- Same `ApiResponse<SearchEventsResponse>` envelope as POST search, plus `nextCursor:
  string|null`; `searchSource: "catalog"`, `freshness.stale: true`, and
  `persistedEventIds` are returned. No changes to Event/Evidence/TicketOffer fields.
- `POST /api/events/search` remains compatible; additive optional
  `searchSource: "catalog"|"live"`. User-facing translated warnings:
  CATALOG_SNAPSHOT, CATALOG_EMPTY, CATALOG_PROVIDER_UNAVAILABLE,
  CATALOG_ACCESSIBILITY_UNCONFIRMED. No technical raw strings in the existing warnings UI.
- `GET /api/catalog/events/{eventId}/history?offerId=offer_...` uses the existing
  chronological observation contract (up to 60); history is past evidence, not current
  ticket state, current host revocations suppress claims. Legacy concert history remains
  compatible. Routes require the flag; no browser-facing import or mutation route.
- A/B coordination: Issue #10 (A) and #3 (B) receive contract comments; acceptance and
  real reviewed manifest remain pending. No assumption of their approval.

## Reviewed import contract

Agent A drafts/reviews a JSON artifact in GitHub, using Agent B's normalized Event,
24-hex stable event_/offer_ IDs and evidence claims. Lead/operator independently
confirms that the reviewed commit actually contains the approved artifact, that its
SHA-256 matches, and that source terms/permission support reuse. A commit ref supplied
as text is not itself proof of review. The CLI never pulls URLs or reads providers.

```ts
type ReviewedCatalogManifest = {
  version: 1;
  reviewRef: string; // repository commit URL with 40 hex SHA, approved outside app
  items: Array<{
    sourceId: string;          // pre-enrolled, disabled event detail source
    occurrenceKey: string;     // stable, source-scoped occurrence key from reviewed A/B mapping
    observedAt: string;        // UTC max retrievedAt among evidence; no future timestamps
    event: Event;              // canonical B event, max 40 evidence and 20 offers
    artistNames?: string[];    // matching performer.name / attractions evidence
    onSaleAt?: string | null;  // exact verifiedSaleStart proof
  }>;                          // 1–12
};
```

Source registry must contain the exact canonical HTTPS detail URL with enabled=0 and
current configured organizer/seller host. No auto-enrollment, trust elevation, listing-only
event, arbitrary SSRF reads, inferred facts, unsupported source or suspicious prompt text.
Primary event_identity claim must match source URL; evidence timestamp within 120s of
observedAt. Price, booking, availability, artist and on-sale metadata require their own
proof; absent or unproven availability becomes UNKNOWN. Missing offers in a newer
observation are retained for history/watch FK but current claims cleared, not marked sold out.

Unique (source_id, occurrence_key), unique (source_id,event_id) plus existing PKs;
different ID at same known folded title/city/venue/time is rejected, not weakly merged.
An older revision is stale; exact same artifact revision replays without quota/writes
in normal sequential use. Equal-time distinct revision, ID remapping and stale overwrite
are rejected; cross-source candidate conflict requires A/B manual reconciliation.
Ledger + event/evidence/offer + metadata and observations commit together via SERIALIZABLE
batch (existing driver retries serialization/deadlock only). Concurrent identical replay
confirms ledger after failure; ambiguous writes are never blindly retried. Concurrent
duplicates may reserve an extra conservative ingest unit; existing 200/day cap remains.
Per-item atomics; if item N fails, earlier confirmed items stay, replay whole reviewed
artifact to resume. Latest revision ledger is not a complete import audit trail; ticket
observations are append-only, tied to stable IDs.

CLI is **test-only** and explicitly refuses non-test database names and missing
test guard; no production import command in this PR. Use operator-protected connection
file and artifact locally; never commit credentials. Set approved host env and run:

```sh
EVENTLINK_CATALOG_IMPORT_ENABLED=1 \
EVENTLINK_CATALOG_TEST_URL_FILE=/secure/test-url-file \
node --experimental-strip-types scripts/import-reviewed-catalog.ts \
  /secure/reviewed-manifest.json 'https://github.com/dinhvien04/EventLink_AI/commit/<40-hex>' '<reviewed-manifest-sha256>'
```

## Lead release checklist (not executed)

1. Review PR and A/B schemas; real data/permission review, confirm canonical source hosts
   and source-scoped occurrence IDs. No fake production records.
2. Apply 0007 only after authorized production release, on direct admin connection.
   Existing runtime reads base tables; catalog index/function require no extra writes.
   No runtime grant for workspace_catalog_imports; only reviewed operator may import.
   Audit existing least-privilege grants before enabling. Do not enable migrations 0003–0006,
   smart notifications, email/push, or cron as part of this release.
3. Verify catalog API and POST search on Preview with reviewed real data; verify actual
   provider fallback separately only with approved keys. Confirm no new provider counters
   on cached catalog hits. Approve a production import procedure separately.
4. Enable DB-first only after verified data/migration and Lead approval; rollback is
   flag=0 (legacy provider path), leaving additive schema intact. No automatic production
   rollback/drop, merge or Vercel config change.

## Integration test environment

Existing non-default Neon branch `lead2-sprint4-runtime-review-20261228`
(`br-rough-dew-bs6c7kep`), isolated fresh database
`eventlink_catalog_test_20261228` (no production data copied).
Migration 0001 + 0002 + 0007, reapply 0007 successfully. Test guard gates write suite.
Synthetic examples only, cleaned from dedicated test DB after suite. Run
`EVENTLINK_CATALOG_TEST_URL_FILE=/secure/test-url-file node --experimental-strip-types --test tests/workspace/catalog-database.test.ts`.
Test includes accent/artist/alias/date/budget, pagination, no provider call on DB hits,
provider unavailable and quota exhausted, reviewed source rejection, exact replay,
late/concurrent revisions, atomic collision rollback, cross-source dedup, history,
omitted offers, injection-like text and revoked trust. No live Tavily/Exa or Vercel
test claimed. CI fixture suite deliberately skips guarded live tests unless test URL set.
