# Agent A — Concert MVP / Issue #10 (2026-12-28 ICT)

[Issue #10](https://github.com/dinhvien04/EventLink_AI/issues/10). Main baseline `4b3700b9`; new branch `agent-a/concert-hub` stacked on still-open [PR #9](https://github.com/dinhvien04/EventLink_AI/pull/9), head `28ebe48440bb4f67784be9886175ba74b16d9bbd`. The stacked PR targets `agent-a/issue-5-workspace-privacy` so its diff is only this sprint. Lead should merge/review #9 first and then retarget this PR to main (do not merge automatically). No shared contract file, backend, DB, deploy config, dependency or existing PR #9 changes.

## Delivered

- Public navigation item Concerts plus `/concerts`: catalog GET, keyword artist/title, city and local date range filters, opaque cursor previous/next paging, refresh/retry, loading, empty and malformed/unavailable error states. No scheduled or automatic live provider search on entry. Responsive original UI, VI/EN, text-only/low data design. Separate last successful catalog sync, per-event sync and last source observation timestamps; expand provenance.
- `/concerts/calendar`: date-grouped calendar agenda (current result page), separate performance and sale launch entries, known future countdown, explicit unknown dates section, Vietnam local time. Only server-projected artist names and sale timestamps shown; no client extraction or invented facts. Time passing does not establish ticket stock.
- Existing public detail route: confirmed catalog event only, choose a listed ticket type via button/select, history GET for exact event/offer, chronological observations with price/status/source timestamps, retry and empty states. Status and price are observations rather than checkout inventory. Client re-masks expired price and status using B's 6h/2min freshness windows, matching linked authoritative claim and valid timestamps; uses a local clock only, not network polling. Price unknown is not free. Selected-category verification result must match the offer ID for non-UNKNOWN statuses; existing manual verify, consent-based watch and planner paths remain.
- Concert seller CTA requires successful detail lookup, exact safe booking URL matching authoritative linked evidence, and evidence within 6h; no inferred seller from brand/domain, no CTA from stale cache or unconfirmed URL. Historical source links remain informational. No payment/checkout/reservation.
- New local frontend contract/validators for GET catalog and history match Issue #10; existing Lead-owned shared types unchanged. Artist names and onSaleAt trust Lead's evidenced projection (contract does not supply a dedicated per-field evidence ID); empty/null means unknown. No production fixtures or synthetic events.

## API integration boundary

The Lead-owned catalog/history APIs are not in the tested baseline. The pages make real same-origin GETs to the specified routes; missing/non-JSON/malformed routes produce error UI, never fixture results. Tests intercept network with labeled synthetic data. Lead must supply GET /api/concerts and GET /api/concerts/[id]/history, evidence-backed artist/sale fields, cursor semantics, and matching seller-source evidence. Re-run integration when merged; no claim that live catalog sync or tickets work yet. Conservative seller CTA may remain hidden if backend supplies only bookingUrl without exact linked authoritative evidence.

## Reproducible walkthrough (fixture-only, no provider calls)

From this branch:
```sh
npm ci
npm run build
npx playwright install chromium
npm run test:e2e -- tests/ui/concerts.spec.ts
```
Alternatively use an already installed Chromium via `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium`. Playwright starts the built app on port 3100; route interception is restricted to tests.

1. Catalog scenario: go to Discover, click Concerts. Confirm list, artist names, separate sync/evidence dates and expand sources. Next/previous use opaque cursor. Filter by artist/title, city and both dates. No POST search.
2. Calendar scenario: 390px viewport, click Lịch concert; confirm performance and sale entries, known countdown, explicit unknown dates, switch EN, keyboard skip and axe.
3. Ticket journey: open detail from canonical URL. Verified seller link shown only for matching evidence, unknown seller omitted. Choose VIP, see historical observations after retry on 503 and mismatched payload. Manual recheck validates selected category; explicit consent before watch save. Stale projection test shows unknown price/status and no seller CTA.
4. Error scenario: catalog unavailable, malformed sale date response, retry empty; no fabricated cards.

Test results below reflect this branch only; production and real provider/Neon/cron data were not accessed.

## Final verification

- `npm run lint`, `npm run typecheck`, `npm run build`: PASS.
- `npm test`: 19/19 passed (4 new contract/freshness/calendar tests).
- Full Node globs `tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`: 81 passed, 0 failed, 5 opt-in live Neon skipped.
- Actual local production HTTP smoke with blank database URL, AI/cron off: `/concerts` and `/concerts/calendar` returned 200; catalog and history API returned HTML 404 because Lead routes are not yet merged. Existing client maps HTML 404 to unavailable, without mock data.
- Lead comment confirms upcoming/date-unknown default, Vietnam local date filter, catalog limit 20, max 60 chronological history observations, metadata absent/empty/null. UI accepts absent/null metadata as unknown and validates history bound.
- Chromium Playwright: **24/24 passed**, 5 new concert cases + 19 regressions including PR #9. Six automated axe WCAG 2/2.1 A/AA scans (Discover, Event Details, Assistant, privacy modal, Concert Hub, mobile concert calendar): zero reported violations. Mobile 390px hub/calendar no horizontal scrolling; keyboard skip navigation tested on a cold document. Automated checks are not full manual accessibility certification.
