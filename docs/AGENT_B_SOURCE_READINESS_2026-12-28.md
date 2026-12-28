# Round 3 — concert source readiness (issue #16)

Review date: 2026-12-28 (Vietnam). Base: main `45f9e2120d7e197e14f011afc1f072bf2c141c20`.
Decision: **NO LIVE SOURCE APPROVED OR ENABLED**. Lead (#12) owns the final
registry, permissions, budget, smoke run and activation. This change does not
add hosts, fetch any actual organizer/seller payload, authenticate, purchase,
touch production data, or enable scheduling. Research is limited to publicly
published documentation and indexed examples. Public visibility, robots rules
and technical attainability are not a license to collect/reuse content.

## Candidate selection

| Candidate / authority | Published access and fields | Permission, bounds, freshness | Decision |
| --- | --- | --- | --- |
| **Vietnam National Symphony Orchestra (VNSO)** — official orchestra website, identified by the Ministry of Culture, Sports and Tourism | Public official season announcement and concert detail pages show title, dated performances, venue, performers, ticket classifications and advertised prices where explicitly published. Some language variants and past events can differ. No verified public feed/API or published machine-readable schema. No published machine-access auth or quota. | No recurring automated retrieval/republication authorization located. Ticket policy covers purchases, not scraping. robots.txt not independently verified; no freshness SLA. Listed price/availability is not a verified current offer or guaranteed stock. | **Primary proposed small pilot**: one organizer, one approved feed or exact event/listing URL, preferably owner-provided Schema.org JSON(-LD). Obtain written permission, confirm actual format and limits first. No HTML site-specific scraping adapter. |
| **Ticketbox** — Ticketbox LLC, official authorized seller platform | Official MCP documentation advertises a free read-only streamable HTTP endpoint, no auth, event search and event/showing details, ticket classes, published prices, availability and booking links. Exact callable tool names, input/output schema, numeric quotas not verified from the published landing page; no calls made. | MCP terms permit the described AI-assistant interaction, prohibit abusive/large-scale scraping and reverse engineering; service may rate-limit or block. No explicit approval for scheduled bulk collection, periodic persistence or republication; data from organizers and not guaranteed complete/current. No freshness SLA. robots policies of MCP and website not verified. No purchase, user account, payment or personal data needed. | **Alternative**: request written recurring-read/reuse permission, precise bounded contract, documented rates and freshness. No MCP adapter or speculative tool arguments. Different transport would need a separately reviewed implementation subject to same quotas/provenance. |
| **Ticketmaster Discovery API** | Official discovery API documents API-key authenticated event search/detail, venue, attraction and price ranges where available. Published country code list doesn't include Vietnam. | Published default quota information differs across documentation (5,000/day; 5/sec in Discovery docs vs 2/sec in FAQ). Confirm before use; not usable via collector's unauthenticated exact-URL reader. | Not selected: no verified Vietnamese coverage, new key/transport and license review required. No API call or credentials. |

### Official documentation reviewed

- VNSO (official organization site): https://vnso.org.vn/en/home
- VNSO official 2026 season announcement: https://vnso.org.vn/en/vietnam-symphony-orchestra-announces-2026-season-985
- Example official detail page (documentation-only, not fetched by collector): https://vnso.org.vn/en/dat-ve/subscription-concert-vol-188-12
- VNSO ticket policy: https://vnso.org.vn/vi/chinh-sach-ve
- Ministry organization identification: https://chat.bvhttdl.gov.vn/dan-nhac-giao-huong-viet-nam-606569.htm
- Ticketbox MCP documentation: https://mcp.ticketbox.vn/
- Ticketbox MCP terms: https://mcp.ticketbox.vn/terms
- Ticketmaster Discovery API: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/
- Ticketmaster country codes: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/
- Ticketmaster FAQ: https://www.developer.ticketmaster.com/support/faq/
- Robots locations to check with owner before approval: https://vnso.org.vn/robots.txt, https://ticketbox.vn/robots.txt, https://mcp.ticketbox.vn/robots.txt. Status unknown, not assumed permitted.

## Implemented pilot format — synthetic only

Schema.org publishes [EventSeries](https://schema.org/EventSeries),
[subEvent](https://schema.org/subEvent), [MusicEvent](https://schema.org/MusicEvent),
[ItemList](https://schema.org/ItemList) and [Offer](https://schema.org/Offer).
The contract fixture is an owner-approved hypothetical JSON/JSON-LD season
listing with explicit MusicEvent children in EventSeries.subEvent. This is a
documented format, **not a claim that VNSO, Ticketbox or any named provider
actually emits it**. HTML embedded JSON-LD uses the same bounded extractor.
Event links are followed one hop only after validation; typed inline children
without off-page links are listing observations. Parent values, schedule-only
occurrences, recurrence expansion, remote @id graphs, implied venue/lineup,
availability and prices are never inherited or invented.

- Existing `ConcertSource`, `ConcertCollectionOptions`, `ConcertBatchResult`
  and quota reservation contract unchanged. Ordinary search/verify parsing
  remains on the existing non-concert mode.
- Dates: explicitly valid calendar dates or ISO timestamps; date-only stays
  untimed; Vietnam-local event time can follow the existing localized event
  convention; sale-release timestamps require explicit zones. Invalid dates,
  reversed end chronology, contradictory sale windows, unsupported child
  records and bounded traversal yield warnings, partial results or no item.
- Direct category stock requires fresh explicit source evidence. Listings
  (including accidentally configured direct series/list containers) never
  certify available **or** sold out; recorded source claim remains evidence.
  Event-wide HTML labels are not assigned to a child of a container.
- Offer identity/category disagreements and duplicate sibling conflicts
  suppress price, inventory, currency, booking/check assertions as appropriate.
  No inferred price/currency/stock from CTA, count, absence or generic label.
  Explicit named artists only; no parent lineup inheritance, preserve accents.
  Untrusted/restricted booking links are omitted, never visited.
- Evidence for each emitted claim retains source URL/retrieval timestamp;
  caps 12 records per page, 12 offers per record, 12 names, 40 evidence
  entries per merged observation, 32 discovered links, up to 8 pages,
  min(12, maxPages*4) HTTP reads, 25s max deadline, two concurrent batches
  per process. All redirects remain exact-canonical, same approved origin,
  safe reader checks robots, DNS/IP and path/query safety. No recursive
  traversal, page pagination, authentication, browser or paid-provider call.
- Incomplete results can contain good observations; **absence is never a
  deletion, cancellation, closure or sold-out signal**. The durable caller
  must preserve prior unaffected data and avoid ambiguous claim upgrades.
- Tests in `tests/events/concert-source-readiness.test.ts` use only synthetic
  HTML/JSON-LD, timestamps, URLs (example.org), reader, prices and lineup.
  No fixtures fallback at runtime and no imported real concert records.

## Lead onboarding checklist — every gate must pass

1. Record official owner/contact and exact organizer/seller authority; verify
   HTTPS domain/control, exact canonical read URL(s), expected redirects and
   event scope. Do not trust HTML assertions as proof of ownership.
2. Obtain written permission for repeated machine reads, allowed frequency,
   storage/retention, derived evidence and republication/display; confirm
   permitted content, attribution, rights and revocation process. Review
   current terms and robots with owner; forbidden/unknown policy fails closed.
   For Ticketbox, confirm MCP-specific permission and exact documented tool
   contract; no undocumented endpoints or keys in query/records.
3. Obtain source-issued sample format, field semantics and time zone
   (event/session, explicit SKU/category, stock vs sales open, price currency,
   publication/update time, source freshness and cancellations). Document
   expected malformed/partial response, bounds, any auth and numeric rate
   limits. No login, checkout, anti-bot bypass, sensitive URL, personal data,
   scraping of protected pages, or guessed availability.
4. Add synthetic representative fixture and parser tests, prove deterministic
   session/event and offer IDs, evidence per claim, same-origin exact binding,
   deny unsafe/redirected URLs, bounded failures and no overwrite/deletion
   from absence. If actual approved format differs from documented fixture,
   add another integration before activation.
5. Lead reviews registry source **disabled** by default; keep existing
   config/host/cron flags unchanged until approval. Use durable global quota
   reservation from `concertBatchBudget` (reserve entire HTTP upper bound
   incl. robots and redirects plus catalog ingest maximum) and per-source
   frequency below owner limit; fail closed if quota storage/reservation is
   unavailable. No paid search, AI provider or credentials for this collector.
6. Only after all prior gates pass, Lead performs one controlled, small
   read-only smoke run against the **exact approved URL(s)** (e.g. maxPages=2
   subject to provider limit; deadline <=25s). Record approvals, bounded
   attempted/actual read counts, UTC timestamps, sanitized warnings, observed
   event/session/offer source evidence, explicit price and release/status
   (or UNKNOWN), exact returned URL, safe rejection of unexpected redirects.
   Compare with official listing directly; no purchase, personal data or
   production mutation. Do not infer live stock from synthetic tests.
7. Repeat a bounded run only within approved cadence; verify idempotent
   ingest/diff by exact IDs, explicit changed claims versus absence,
   retry/partial behavior, no destructive updates. Verify Lead's durable
   accounting, storage and disabling controls. Record smoke signoff before
   enabling one reviewed source. If policy/freshness/format changes, disable
   immediately and re-review instead of expanding or bypassing restrictions.

**Current gate status:** candidate and synthetic format researched;
permission, robots verification, approved source sample, transport/quotas,
live smoke and activation are all pending. Zero approved live sources.
