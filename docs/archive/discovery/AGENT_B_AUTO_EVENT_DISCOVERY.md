> Historical branch handoff. Runtime wiring, queue migration and flags are superseded by [integration handoff](PRINCIPAL_INTEGRATED_DISCOVERY_2026-12-28.md).

# Agent B — automatic Vietnam event discovery

Branch: `feat/auto-event-discovery`. Base: P0 hotfix on main `24d396c`. No frontend, live Neon, migration, secret, source-enrollment, deployment or real provider requests in this change.

## Scheduling and budgets

- Start a daily plan at **06:00 Asia/Ho_Chi_Minh**, equivalent to **23:00 UTC on the previous calendar day**. `AUTO_DISCOVERY_CRON_UTC = "0 23 * * *"`; the authenticated GET route `/api/events/discovery/cron` seeds the current VN day only at/after 06:00, idempotently. Exactly eight deterministic tasks/day: national concerts, national events, North, Central/Highlands, South, two rotating city-cluster queries, community/career/culture. This is coverage-oriented discovery, not an assertion of comprehensive event inventory.
- Cron drains at most two jobs per invocation, with a 15s retrieval budget/job and 45s invocation budget. **A daily-only trigger cannot drain all eight jobs**. Lead should schedule the same authenticated route every ten minutes (UTC `*/10 * * * *`, includes 23:00 UTC) using an approved runner that supports this cadence. On a daily-only hosting plan use an approved separate retry runner, not an unreviewed paid upgrade. Trigger timing is best-effort by scheduler; no activation/config changes in this PR.
- Four attempts/job including crash recovery; reuse the existing Durable Retry exponential backoff (`noticeRetryDelay`) and honor explicit provider Retry-After, with a two-minute fenced lease and expiration at next VN 06:00. Expired jobs/dead letters remain inspectable. No permanent loss inferred from empty results. A partial batch with real observations commits those observations and is marked partial; empty transient batch retries.
- **600 actual automated provider-call reservations per UTC calendar month**, counted inside existing shared 3,000 month, 120/day, Tavily 1,000 and Exa 2,000 caps. Atomic fourth cap row `retrieval:provider-month:auto-discovery`; included by existing monthly cleanup rules. No refunds (even transport failure), no artificial provider refusal. A cache hit does not reserve a paid call. Exa remains available only after real Tavily exhaustion/refusal, not ordinary 429, HTTP read errors, missing keys or empty search.
- Separate six HTTP-read attempts/job, reserved conservatively against shared 80/day source operations, including robots/redirect attempts. 8 normal jobs reserve at most 48 source operations/day; retries share the existing cap. Up to ten indexed hits, two concurrent direct reads, at most two same-origin granted detail links. Existing byte limits, DNS/public IP pinning, robots and strict canonical redirects remain in force. No paid crawl/extract endpoints.

## Permissions & normalization

No default provider/source grants. Tech Lead must confirm the service agreements allow recurring search, retrieval, storage and display and keep written approvals outside GitHub. The two server-only environment manifests accept canonical UTC ISO expiresAt (including milliseconds), opaque permissionRef, scopes:

```json
[
  {"provider":"tavily","permissionRef":"SYNTHETIC_APPROVAL","expiresAt":"2030-01-01T00:00:00.000Z","scope":"scheduled_search"}
]
```

```json
[
  {"origin":"https://organizer.fixture.example.org","pathPrefix":"/events/","allowQuery":false,"permissionRef":"SYNTHETIC_APPROVAL","expiresAt":"2030-01-01T00:00:00.000Z","scope":"scheduled_read_store_display"}
]
```

Illustrative fixture only, **not a live approval**. Manifest names: `EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS`, `EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS`. Source grants must cover the explicit HTTPS origin + directory prefix + optional query; host must additionally be in the existing reviewed organizer/seller allowlist. Narrowest path grant wins (including deny-by-expiry/query); no wildcards, unsafe paths, credentials, cross-origin redirect, or self-declared authority. Grant must cover the request deadline, and is checked again before commit. Existing exact-URL concert collector permission is independent and not broadened by this route.

Only fetched direct detail events with reviewed event_identity evidence, explicit VN country or recognized VN city, explicit date in a bounded 120-day horizon and fresh source observation can enter the store. Structured dates/locations, explicit bilingual labels, typed category, stable IDs and existing dedupe reused; ambiguous listing stubs and unverified links never become database events. Conflicting publisher occurrence IDs quarantined. No fake tickets: offers stripped, ticket/lifecycle/sale claims omitted, no price/history/sale notifications; dedicated exact-source collector still owns those. Concert artist metadata is evidence-derived only. Discovery is incremental, absence never signals cancellation/deletion.

## Agent C contract

`src/server/auto-discovery/port.ts` defines the storage surface:
- `seedDay`: unique day + key, immutable task identity, idempotent and never reopens completed work.
- `claimDue`: transactional compare-and-set lease with server token, expiry, attempts; skip terminal or expired jobs, recover abandoned leases and dead-letter exhausted work. No request/model supplied query.
- `commit`: one atomic transaction fencing the active lease & task expiration & source grant expiration, idempotent event upsert/observation receipt, catalog-ingest quota and completion. Use stable event IDs and canonical source provenance; do not overwrite newer authoritative data or ticket/artist/history data with absent values. Existing catalog write helpers need an identity-only merge, not an unconditional catalog overwrite. Preserve explicit date-only `localDate`. Do not enroll a concert source or generate notifications. Return true only for a committed fenced acknowledgement.
- `retry`/`dead`: fence by live token, attempts and expiry; dead letter inspectable, no stale completion. Lost commit acknowledgment retries harmlessly.
- `configureAutoDiscoveryStore(db => ...)`: Agent C binds real durable adapter from a composition root imported by the cron route. No runtime in-memory fallback, no use of concert-source tables to store fake search URLs.

Agent C owns schema/migrations and Neon verification; this PR deliberately **does not bind a production store or enable cron**. The SQLite contract fixture is test-only, not a production implementation or proposed schema. The cron returns 503 until the durable factory and reviewed grants are present, even if a secret/flag is set. After integration and isolated Neon concurrency/lease/permission tests, Lead configures `AUTO_DISCOVERY_CRON_ENABLED=1` plus existing `CRON_SECRET`, approved manifests and trusted host config; exercises a bounded production smoke; then enables the approved scheduler. No actual source or provider request was made during development.

## Test commands

```sh
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e
```
