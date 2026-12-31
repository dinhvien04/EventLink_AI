# Principal integration — nationwide event discovery (2026-12-28)

This is the authoritative integration of four previously independent branches:
- #28 (UI): persisted preview, evidence-aware controls, filters, pagination, bilingual accessibility.
- #31 (catalog): indexed catalog queries, reviewed import, ticket history and current trust checks. The Discover preview reads GET /api/catalog/events?limit=6; if the flag is disabled/unavailable it falls back to the existing concert preview. No paid provider call on page load.
- #29 (Tech Lead 2): shared atomic 600 automatic + 2400 interactive lanes, 1000 Tavily + 2000 Exa and 3000 overall (120/day). Legacy consumption counts against interactive; only genuine primary exhaustion permits Exa.
- #30 (Agent B): 8 region/category/city rotating daily queries and reviewed provider/source grants. Its scheduler now uses a real fenced durable adapter, not the old unwired port. The competing scheduler and duplicate endpoint/ledger have been removed.

## Canonical runtime
- Single general discovery endpoint: GET /api/events/cron; server-owned CRON_SECRET and EVENTLINK_VN_DISCOVERY_ENABLED=1 required. No registered schedule; ops/vercel/nationwide-cron.example.json remains an example (23:00 UTC = 06:00 ICT next day). Existing concert and watch refresh endpoints remain independent.
- Neon migrations: 0007_event_catalog.sql then 0008_event_discovery_jobs.sql, followed by reviewed restricted runtime grants. No migration run automatically on deployment. Both migrations and grants were exercised in isolated eventlink_integrated_verify_20261228 on a nonproduction branch.
- Eight day/task jobs, up to nine claims and three workers per invocation, 48-hour expiry, 4-attempt bound, lease fence, retry/backoff and dead-letter status. Daily Hobby delivery is approximate; without more authorized triggers retries wait for the next run. Manual 30-day terminal retention and read-only health queries are in ops/neon.
- Source operations reserved conservatively (6 per automated task), no invented inventory, price, or ticket claims. The scheduled collector only inserts new identities with current permitted direct source evidence, atomically with the job acknowledgment. Existing identities, ambiguous shared URLs and registered concert sources are held for collector/operator review, not overwritten. Do not treat a catalog observation as permission or as current ticket availability.
- Existing concert notification/history machinery remains untouched. Automatic broad-discovery updates, global occurrence reconciliation and all-category notifications are not implemented; new events can be browsed/searched without paid retrieval after catalog activation.

## Release gates
Both EVENTLINK_CATALOG_DB_FIRST_ENABLED and EVENTLINK_VN_DISCOVERY_ENABLED remain off by default; no active vercel.json schedule, source grants or production migration. Never put provider credentials or reviewed source documents into the repo. Actual source/provider permission manifests, approved real records and an operational scheduled retrieval smoke are still prerequisite for enabling automation. User-facing fallback must not fabricate data if providers or the catalog are empty.
