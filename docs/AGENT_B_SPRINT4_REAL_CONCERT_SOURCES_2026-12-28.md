# Sprint 4 — Real concert source adapter / Issue #12

**Review date:** 2026-12-28 ICT. Baseline main
`6df156b85edd6ab97629e4200f6f9237281a7b90` (integrated Round 3).
**Disposition: disabled / no production source enrolled.**
This sprint implements a real documented API contract, not a live-data
smoke run. Only GitHub access is available; no source credentials,
permission correspondence, registry mutation, schedule, DB migration,
deployment, paid service or production API request is performed.

## Source research and decision

| First-party candidate | Documented access / evidence | Decision |
| --- | --- | --- |
| **Ticketbox (Vietnam)** | [Official MCP](https://mcp.ticketbox.vn/) advertises a read-only Streamable HTTP interface for event discovery, detail, dates, ticket information and official booking links. [Terms](https://mcp.ticketbox.vn/terms) permit the described AI-assistant access and prohibit abusive/large-scale scraping and reverse engineering. No verified callable tool schema, numeric quota, periodic persistence, image/republication rights or freshness guarantee. | Priority Vietnam candidate; request written permission for bounded repeating reads and retained evidence/history, precise documented schema and quotas. No speculative MCP calls, HTML scraping or invented tool names. |
| **VNSO / Vietnam organizers** | [VNSO official season](https://vnso.org.vn/en/vietnam-symphony-orchestra-announces-2026-season-985), [ticket policy](https://vnso.org.vn/vi/chinh-sach-ve), and Round 3 readiness report establish public official announcements, not licensed automated feed access. No organizer-issued machine contract or permission located. | Existing Schema.org collector remains available for an owner-approved exact listing/feed. Contact organizer for licensed structured feed and rights. Disabled/unregistered. |
| **Ticketmaster Discovery API** | [Discovery v2](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/) explicitly documents key-authenticated search, event IDs, dates, embedded venues/attractions, public sales window, price ranges and URL/image fields. Supported markets include Singapore, Thailand, Malaysia; Vietnam is absent from the published country list. [Getting started](https://developer.ticketmaster.com/products-and-docs/apis/getting-started/) documents daily/rate limits; [FAQ](https://developer.ticketmaster.com/support/faq/) and [terms](https://developer.ticketmaster.com/support/terms-of-use/) require compliance, restrict storage to reasonable service periods, and reserve blocking for heavy non-user-triggered calls. | **Implemented Singapore-only pilot** to exercise the actual documented API, not to claim Vietnamese coverage or guaranteed SG result. No credential, persistent reuse approval, branding/retention review, live response or image rights confirmed; adapter remains **disabled**. |

API docs describe an authorized machine interface, but access to that interface
does not by itself authorize indefinite history or scheduled republication.
Ticketmaster requires its own issued API key. No credential requested from the
user, no hidden endpoint or provider bypass. The actual source onboarding
decision remains with Lead #2; only documentation has been inspected.

## Implementation

- The existing scheduler -> `collectConcertBatch` -> durable leased sync ->
  catalog/history path is unchanged. No shared public contract or DB schema
  change. The exact key-free listing URL is dispatched to the dedicated
  adapter; the general reader continues to reject authentication parameters.
- Scope: one Singapore music listing using `source=ticketmaster`, one page
  (up to 12 records); no detail calls, pagination, checkout, browser scraping
  or following user/provider URLs. Same read/deadline/size caps, bounded
  diagnostics and durable source-operation reservation. API request is one
  counted HTTP read (not a Serper/Tavily/Exa search-provider call).
  Fixed HTTPS endpoint uses the existing public IPv4 DNS pinning and TLS,
  no redirects, credentials only on the outgoing API request, no raw error
  disclosure, no retries. At most one in-flight API read per process and
  at least 1 second between starts. Existing registry lease and global
  reservation/cadence are still required across instances. 429/401/403 and
  malformed responses return partial/failed collection, never invented data.
- Provider event ID and event-wide offer ID are stable across refreshes.
  Identical same-ID observations deduplicate; conflicting duplicates are
  withheld. Distinct provider IDs are not fuzzy-merged (cross-provider
  identity is intentionally unresolved absent reliable matching proof).
- Explicit event names/IDs, qualified dates, single reviewed Singapore venue,
  named music attractions, organizer if published, and public seller event
  link. Link host must independently be an allowlisted authorized seller.
  The public link is API-declared, not a claim it was separately fetched.
  Date-only remains untimed; no inferred timezone, accessibility or lineup.
- Public-sale schedule is not presale or inventory. Exact UTC
  `Offer.availabilityStarts=<instant>` evidence is compatible with the Round 3
  catalog/ICS proof gate. Invalid or contradictory windows, postponed,
  rescheduled and canceled events suppress release reminders; generic
  `offsale` never means sold out. Only official sales-open / scheduled or
  explicitly closed states are emitted; no AVAILABLE_VERIFIED or SOLD_OUT.
  A coherent published SGD standard price range is event-wide, not a
  category/SKU, actual payable total or stock confirmation. Missing price
  has null amounts/currency. Absence/pagination never means closure/deletion.
- Evidence uses the exact non-secret API listing URL and retrieval instant.
  A distinct evidence entry records the provider-published official seller
  link; this keeps the public catalog source binding intact. API evidence
  link requires authorized access; public users use official seller link.
  No credential in returned objects. Existing manual verification/watch
  services are not changed; they may return UNKNOWN when unauthenticated
  corroboration cannot be refreshed. The existing sale-calendar exporter
  uses the sale evidence URL as its ICS URL, so for this source it would
  contain the key-free API endpoint rather than the public seller page.
  Ask Agent A/Lead to use the already proven official seller link for the
  calendar action before real activation; this PR does not change UI or notifications.
- Images default to omitted. If Lead independently verifies explicit image
  usage/republication rights (including attribution/revocation), an exact
  allowlisted HTTPS non-fallback image URL may be exposed as `event_image`
  evidence only. No image file download or new Event image field. Do not add
  an image URL merely because Discovery returns it; do not enable UI display
  without rights and attribution. Revocation/retention needs explicit Lead
  handling of any already persisted evidence before source activation.

## Activation checklist — Lead #2 only, after approval

1. Obtain provider confirmation of repeating reads, allowed cadence/quotas,
   public attribution/branding, retention of event facts and price/status
   history, associated images/revocation and deployment/use-case rights.
   Confirm actual Singapore provider coverage and official seller domains.
   If required retention cannot be met with the existing store, leave disabled.
2. Obtain authorized scoped key (never commit it); only after approval add
   exact registry source **disabled** (`kind=listing`):
   `https://app.ticketmaster.com/discovery/v2/events.json?classificationName=music&countryCode=SG&size=12&sort=date%2Casc&source=ticketmaster`.
   Add exact reviewed API/seller hosts to existing
   `EVENTLINK_AUTHORIZED_SELLER_HOSTS` (no wildcard).
3. New server-only flag `EVENTLINK_TICKETMASTER_CONCERTS_ENABLED=1` and
   `TICKETMASTER_API_KEY` are both required; unset flag disables even if a
   key and enabled registry exist. Optional
   `EVENTLINK_TICKETMASTER_APPROVED_IMAGE_URLS` is a comma-delimited
   exact canonical HTTPS URL allowlist, empty by default; verify/document
   each image separately before adding. No settings changed in this PR.
4. Confirm runtime role, quota/lease, key handling and source enrollment
   authorized by owner. Conduct one bounded read-only smoke and record
   actual API response shape, source timestamp, IDs, field/evidence coverage,
   sanitized errors and lack of stock guarantee. Compare with public seller;
   no purchase or production data writes until Lead approval.
5. After actual approved smoke, verify sync -> catalog/history -> user
   calendar, idempotency/retention and disable procedure on isolated data.
   Register schedule only after all Round 3 production gates pass. If
   permission, credential, field contract or coverage fails, keep disabled.

## Test evidence

All adapter fixture data is synthetic and documentation-shaped; none is
claimed to be a real concert, artist, price, image, or provider response.
Tests cover gating, dedup/identity, exact sale proof, price, image rights
opt-in, conservative status, malformed/conflicting data, source failure,
and the actual leased sync -> SQLite catalog/history integration. The
existing off-page JSON-LD collection path remains unchanged.

**Live results: 0 approved sources, 0 live reads, 0 real events ingested.**
Blocker: permission/retention + key + source contract smoke + runtime
readiness. Vietnam-first integration remains pending Ticketbox/VNSO/organizer
approval. No production mutation or external account login.

Local verification on the tested code: lint, typecheck, package test and
production build all exited 0; package test 26/26; full CI Node globs
148 total (143 pass, 0 fail, 5 intentional live-Neon opt-in skips), including
6/6 new adapter tests. No live Neon or browser/production smoke claimed.
