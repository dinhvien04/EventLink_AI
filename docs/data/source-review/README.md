# Vietnam event-source review — 2026-12-29 (ICT)

**Review-only; not a runtime manifest, not approved for ingestion.** Base main:
`94550eccc4db506c7d2a3af59301b74240125f7c`. This is a manual evidence
inventory for Agent B, Agent C, Lead 2 and Principal, complementary to
[the integrated nationwide discovery handoff](../../archive/discovery/PRINCIPAL_INTEGRATED_DISCOVERY_2026-12-28.md)
and [the source permissions audit](../../archive/sprint-04/LEAD2_SPRINT4_VIETNAM_SOURCE_PERMISSIONS_2026-12-28.md).
It does not modify any runtime sources, feature flags, schedules, DB or frontend.

## What was checked

[Event/source review manifest](vietnam-2026-12-29.json) contains 30 distinct
HTTPS URLs and 26 records (11 detail-page candidates, 15 HOLD leads).
The review is a sample from across Vietnam, prioritizing upcoming live music
and year-end cultural programs, not a comprehensive inventory of all provinces.
Sources were manually checked via public web-search index/opened indexed text
on 29 Dec 2026 ICT; `indexAge` is the age reported by that service, **not**
a direct crawl timestamp or confirmation that a page is current. The candidate
schedule fields are advertised local times normalized to UTC (Vietnam +07:00).
Titles, schedules, venues, published artist names and nominal ticket prices
are facts, paraphrased rather than storing promotional text, images, seat maps
or customer/payment data. No checkout, registration, notification, crawler,
paid provider API or Neon request was attempted.

| Area | Detail facts | HOLD | Representative places |
| --- | ---: | ---: | --- |
| North | 5 | 6 | Hà Nội, Hải Phòng, Tam Đảo, Ninh Bình, Quảng Ninh |
| Central | 1 | 4 | Huế, Đà Nẵng, Khánh Hòa |
| Highlands | 4 | 1 | Đà Lạt (Lâm Đồng) |
| South (excluding Mekong) | 1 | 2 | TP.HCM |
| Mekong | 0 | 2 | Cần Thơ, Phú Quốc (An Giang) |
| Total | 11 | 15 | Five review regions |

Mekong coverage is **leads only**: the Cần Thơ sources are secondary and the
Phú Quốc source covers several venues/nights/packages, with a booking shell.
Do not claim the catalog is nationwide-complete. Further targeted review is
needed for Tây Nguyên outside Đà Lạt, the Northwest, the Northeast outside
Hải Phòng/Quảng Ninh, north-central provinces, southeastern provinces outside
TP.HCM, and the Mekong Delta. Region labels are coarse review labels, not an
administrative gazetteer.

### Ticket evidence

8 detail records contain a published positive-price range, one explicit free
admission, one organizer consultation channel (Hồ Gươm Opera), one unknown
(Huế). Prices are nominal advertised VND tiers, not current cheapest
purchasable offers, all-in costs or guaranteed availability. Special child
prices, promotional prices, seat inventory, fees and taxes are not normalized
unless explicitly identified in the record. All `availability = UNKNOWN`,
all `onSaleAt = null`, and unknown price is null, never zero. Only the
Dragon Ocean Đồ Sơn announcement explicitly supports free admission; its
19:00 time is for **admission**, not an asserted performance start.
Exact event-detail URL is also the published ticket channel when `ticket.sourceId`
references that source; an unknown channel has null sourceId.

TicketGo and Lululola pages may display slots or sold-out labels; the search
index is not a live transactional inventory. Do not use them to emit a
ticket-status or on-sale notification. Do not treat an announced sale or form
as a verified sale-start timestamp. Published artist names are manual facts;
they are not structured performer evidence and must not trigger artist alerts.

### Source permissions, scope and priority

Each source row identifies an exact HTTPS URL, publisher, observed page kind,
candidate role and index age; event records link their factual evidence to
that URL. The URLs are syntax-canonicalized (not a DNS safety/ownership
assertion). Every row has `enabled: 0`, `permissionStatus: NOT_GRANTED`,
`permissionRef: null` and `accessMethod: WEB_INDEX_MANUAL_REVIEW`. The
envelope explicitly forbids production import and crawler use. No source
rights or official-seller status are inferred from domain, logos, public
access, form or robots rules.

- **Priority A:** direct organizer/venue show detail (Hồ Gươm Opera, Lululola,
  Dragon Ocean); direct government/organizer event information (Huế). Verify
  the exact event identity, legal publisher and allowed read/store/display
  scope; a venue name alone is not a verified legal organizer.
- **Priority B:** TicketGo event-specific seller pages; contact the seller
  and BTC about event-level authorization and permitted use. Its
  [published terms](https://ticketgo.vn/page/chinh-sach-bao-mat-va-cac-dieu-khoan)
  were reviewed as a reference only, not a license for EventLink. Preserve
  the seen URL; reconcile www/non-www and /public aliases before assigning a
  canonical occurrence. Ticketbox's current repository handoff permits
  read-only assistant use subject to its terms, not recurring storage or
  redistribution. Its Đạt G page was a shell when opened.
- **Priority C:** destination/gov lists, local press and multi-event series
  (Da Nang, Cần Thơ, Khánh Hòa, Phú Quốc, Nguyễn Huệ) as corroboration/leads
  only. Obtain individual primary detail pages; do not treat listing links
  as event identity evidence. A portal's public-authority role does not
  automatically qualify as `official_organizer` in configured trust.
- **Not added to operational source registry:** VNSO/HBSO, Ticketmaster,
  broad search feeds and any social or resale sources without an exact
  supported occurrence. See the prior permissions audit for their actual
  readiness. No expansion of search credit limits or provider grants.

### Important HOLD decisions

- VNSO volume 189: official calendar 13:00 vs seller 20:00; unknown time zone
  on the first. Do not assume UTC.
- Da Nang Concert #3: official city plan 19:30 vs later direct tourism page
  20:00. Need confirmation even though the newer page is more specific.
- Ký ức Hà Nội 2: the TP.HCM seller page mixes date/location information for
  Hà Nội and Hồ Chí Minh. No canonical event ID.
- Hồ Văn Quán and Sóc Sơn: event body contains specific evening hours but
  top-level all-day schedule conflicts; don't normalize the placeholder.
- Festival Hoa Đà Lạt: indexed facts exist but the opened page was loading.
- Quảng Ninh: indexed result only; open failed. Ninh Bình has date but not
  precise hour/entry conditions.
- Phú Quốc: published packages (including countdown price) are not standalone
  concert tickets. Do not merge separate venues and package entitlements.
- Cần Thơ and Khánh Hòa: media reports are useful corroboration, not primary
  event or seller identity. No inferred free entry.

## Handoff to existing contracts (separate approval required)

This deliberately does not have `version`, `items`, `reviewRef`,
`observedAt`, runtime `Event.id` or `officialUrl`. Its local identifiers
are review keys, not DB IDs. It cannot serve as either
`ReviewedCatalogManifest` in `src/server/db/catalog-import.ts` or
`SourceGrant[]` / `ProviderGrant[]` in
`src/server/auto-discovery/permissions.ts`. No automatic converter is added.

1. Agent B + Lead 2: verify direct source access, URL redirects, precise
   occurrence time, identity, authoritative source type and whether the
   publisher authorizes recurring read, storage and display (or a separate
   one-off manual import). Obtain a documented permission reference, scope
   and expiry where needed. No credential or subscription purchase.
2. Owner + Principal: approve specific evidence and a source permission
   artifact. Resolve HOLD items separately; keep runtime crawling/cron off.
3. Agent C: on separate authorization only, take a fresh authoritative
   observation within the importer evidence window. Use the canonical ID
   from existing extraction and reconciled source occurrence key, not the
   manual IDs. Register a pre-approved disabled exact event source. Materialize
   only `ReviewedCatalogItem` fields and evidence accepted by current importer,
   with real retrieval time, verified source type, event identity and
   explicitly proven offers. Do not copy manual `ADMISSION_START` into
   Event.startsAt or present the nominal price range as live offers. No
   imported artist metadata or `onSaleAt` without the exact structured
   evidence required by the existing contract; ideally absent/null.
4. Use a real reviewed commit SHA as `reviewRef` only after authorization;
   prepare one batch of at most 12 items and check for existing occurrences
   and conflicting IDs. Rehearse nonproduction, with no schedule/notification
   sends, then seek separate production approval. The pending #33 production
   guard/rehearsal must remain separate; merging this PR alone must not
   authorize a data import or make any crawler source eligible.

## Offline validation

From repository root (Node 24; standard library only):

```sh
node scripts/validate-source-review.mjs docs/data/source-review/vietnam-2026-12-29.json
node --test tests/workspace/source-review.test.mjs
```

Both ran successfully on 29 Dec 2026. 28 tests passed; the existing CI glob also discovers the dependency-free wrapper `tests/workspace/source-review-ci.test.ts`, which passed locally; the validator checks
strict envelope/source keys, disabled permissions, unique records/URLs,
evidence links and ticket evidence, timezones, valid intervals, VND values,
and quarantine isolation. This proves structural integrity and fail-closed
review semantics, **not** the current accuracy of events, source rights,
availability, runtime security, or production readiness. No dependencies,
network, or DB access are needed for either command.

The shell's GitHub clone was blocked by an untrusted certificate chain; the
latest main ref and the relevant contracts were read from the authenticated
GitHub connector instead. The full app build/test suite was not run locally
because the complete checkout/dependencies were not accessible; this PR only
adds offline data, documentation, validator and its tests.
