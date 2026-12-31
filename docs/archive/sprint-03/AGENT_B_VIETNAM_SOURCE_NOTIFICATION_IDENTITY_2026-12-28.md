# Agent B — Vietnam-first source review and notification identity

Review date: 2026-12-28 ICT. Base main
`07b4d1bafcac9095159b938a4c5f89fc10fc4ec0` (PR #23 merged).
Scope: source research, collector/evidence/identity contract and synthetic tests.
**No approved live source, no API/tool calls, no source enrollment, no paid calls,
no live database, no sender, no deployment.** PR #24 and #25 are separate and
unmerged at baseline; do not overwrite them. See #12 coordination.

## Vietnam-first candidate review

Public documentation/indexed examples reviewed only. The output below is not a
live listing, ticket quote, inventory result or permission to automate.

| Priority | Official source and evidence | What is documented | Gate / decision |
|---|---|---|---|
| 1 | [Ticketbox MCP](https://mcp.ticketbox.vn/), [MCP terms](https://mcp.ticketbox.vn/terms) | Free read-only Streamable HTTP endpoint for AI assistants, public event search, event details, showing details and ticket classes; purchase elsewhere. Data originates from organizers and can change. | Best Vietnam seller candidate. Documentation forbids abusive/high-volume scraping and reverse engineering and allows rate limits/blocking. No verified exact callable schema, numeric schedule quota, archival/republication rights or stable show/class ID semantics. Request provider permission for specific repeated reads, retained ticket/claim history and display. No tools/list or tools/call, no guessed MCP arguments, no fallback to scraping. |
| 2 | [VNSO (official season)](https://vnso.org.vn/en/vietnam-symphony-orchestra-announces-2026-season-985), [ticket policy](https://vnso.org.vn/vi/chinh-sach-ve), [contact](https://vnso.org.vn/en/contact), [example announcement](https://vnso.org.vn/en/dat-ve/subscription-concert-vol-188-12) | Official concert pages publish programs, date, venue, performers and sometimes ticket classes/prices; official announcements can describe changes to dates and performers. Purchase policy is for ticket transactions. Indexed language/page variants can differ; CTA labels alone are not inventory. | Request a permitted organizer feed or exact public structured event URL, individual stable showing identifier, explicit date/time zone, SKU and lifecycle semantics, cadence, retention/display rights and revocation. Do not assume numeric URL suffix is stable showing identity, infer sale start from event date, or parse human notices as verified stock. No site-specific scraper or allowlist entry. |
| 3 | [HBSO contact and official organization](https://hbso.org.vn/lien-he.html), [program example](https://www.hbso.org.vn/chuong-trinh/vu-kich-ho-thien-nga-978.html) | Public first-party programs may list multiple dates on one page, venue and performers. | Additional south-Vietnam organizer candidate; no documented recurring collection/republication permission or machine schema established. Ask for separately identified showings and an approved feed, not title/URL-level merge of multiple dates. No adapter or host enrollment. |

Ticketmaster PR #23 remains a disabled Singapore-only pilot, not evidence of
Vietnam coverage. Ticketbox's advertised interface is not a documented
scheduled-ingestion license. Public visibility, official ownership, robots
allowance and technical access are separate from permission to retain/reuse
data. No provider credentials, account creation or permission request has been
made; Lead/owner must approve and conduct permission correspondence. Existing
generic Schema.org Event/EventSeries/ItemList reader is suitable only for an
approved documented format; no promise these sites emit that markup. For
Ticketbox, implement its actual MCP tool schemas only after owner/provider
review; no speculative transport in this PR.

## Canonical identity and observation envelope (B -> C/Lead)

Coordinated in PR #24, PR #25 and Issue #12 before coding. No shared public
contracts, DB tables, routes, notification detector/store or scheduler edits.
Import server-only helpers:

```ts
import { verifiedNoticeIdentity } from "../concerts/notice-identity.ts";
import { concertArtistFollowKey } from "../concerts/identity-primitives.ts";
```

1. **Catalog ID unchanged.** Existing event_ and offer_ IDs remain same
   algorithms, and prior records are not migrated. The generic event ID includes
   the start date/location; reschedule can legitimately change it. Never infer
   continuity from a title, fuzzy artist match, current date, slug or a hash of
   those fields. Same-name different shows/venues stay distinct.
2. **Publisher occurrence candidate.** On a single direct, reviewed structured
   concert record only, an explicit single typed
   `identifier:{ "@type":"PropertyValue", propertyID:string, value:string }`
   yields evidence claim `concert_occurrence_identifier`, excerpt
   `identifier.propertyID=<property>; value=<value>`. Property and value use
   bounded token syntax; value is case-sensitive and retains leading zeroes.
   No implicit identifier from URL, @id, self-asserted title, series ID,
   ambiguous array, numeric coercion or unknown field. It is a *candidate*,
   not approval. No new IDs or approvals are generated automatically.
3. **Actual direct provenance.** `ConcertObservation.provenance?` is additive
   server-side metadata: `{ sourceUrl:string, direct:boolean }`. True only
   for an individual fetched detail, including detail found from a listing;
   inline listing/multi-record/merged observations are false (Ticketmaster
   API listing has no direct provenance). Missing is false. C must persist
   this field with actual batch `complete`, source ID, exact URL and timestamp;
   do not infer it from root registry kind, public catalog, or presence of stock.
4. **Pure identity gate.**
   `verifiedNoticeIdentity(sourceId,item,complete,approval,trust?)`
   returns null or
   `{sourceId,sourceUrl,occurrenceKey,eventId,artistKeys,offers,lifecycle,occurrenceEvidenceId}`.
   `approval` is server-owned `{sourceId,sourceUrl,propertyId}`, default
   **absent**. Lead must verify that this *exact field and source URL* denote
   an immutable individual showing ID over reschedule, not series/tour ID or
   a recycled slug. It is not enough that a host is on the source allowlist.
   No registrations/approvals in code. Trust uses existing exact HTTPS review
   and safe URL validation. Exact timestamped official_source/event_identity/
   occurrence evidence must agree with the direct observation. Only
   `stableId("occurrence", sourceId, sourceUrl, propertyId, value)` is used for
   continuity. Cross-source or changed-URL matching is deliberately not supported.
   The helper validates historical identity as of the observation; C/Lead
   must additionally enforce the detector's two-minute *current* freshness,
   post-commit invocation, firstSeenAt and genuine chronological history.
5. **Artist key.** Exact NFC, whitespace normalized, Vietnamese lowercase,
   accent-preserving, no semicolons/controls, same as PR #24 `artistKey`.
   `artistKeys` only emitted if the ordered names exactly match the reviewed
   `artist_names` evidence excerpt and each name is unique. This is an exact
   published-name subscription, NOT a stable global person ID. No automatic
   alias/cross-provider/homonym reconciliation; if ambiguous, do not send an
   artist alert. Provider person IDs require separately approved mapping and
   user-facing disambiguation. Keep default-off artist subscription policy.
6. **Offer identity and provenance.** Existing offer IDs derive event and named
   category/SKU/link. Match only exact same sourceId, sourceUrl, occurrenceKey,
   eventId, offerId and category, with unique valid category and linked fresh
   ticket_offer identity proof. The gate's `offers` are eligible identities,
   NOT price/status verification; PR #24 detector separately validates exact
   price/currency and inventory claims. If event ID, SKU, link, category,
   provider or occurrence changes, never bridge price/status automatically.
   Keep immediate prior unknown/incomplete observations, never leap back to an
   older positive state. No event-wide aggregate price as SKU stock.
7. **Lifecycle.** Fresh explicit structured EventScheduled/EventPostponed/
   EventRescheduled/EventCancelled/EventMovedOnline yields `event_lifecycle`
   with exact `eventStatus=<enum>` even if no offer. Unknown, malformed,
   contradictory state or inventory is incomplete; sale timestamp suppressed
   for non-scheduled lifecycle, inventory never inferred. Lead #24 detector
   must consume this new claim with exact direct source proof and reconcile
   any ticket_status/event_closed state; disagreement fails closed. No
   postpone/cancel from omission, stale evidence, elapsed end or sold out.
   No sale/reopening from price alone. Before notification creation require
   real committed current/prior complete direct snapshot; C persists the
   firstSeenAt and occurrence mapping, not supplied by B or by public clients.

The gate does not send notifications, mutate any DB, authorize source use, or
create smart Store records. It is usable by C/Lead in the separate post-commit
adapter (PR #24/25). Existing manual search/verify extraction mode remains
unchanged. For unapproved sources or missing stable showing IDs, catalog may
still contain a valid independently reviewed observation but **no smart
correlation / artist notification from this helper**. Partial batches can
preserve catalog facts, but not trigger this correlation. No automatic watch
migration when an event ID changes. No production activation.

## Permission/activation checklist

- Obtain exact provider/organizer permission for repeating reads, scope,
  rates, quotas, persistent factual observations/history, attribution,
  cache duration and revocation; document approved stable individual showing
  and ticket class IDs, artists and timezone semantics. Do not treat an
  identifier shaped like a stable ID as proof of its stability.
- Review access and usage rules, robots (where applicable), exact source/
  seller links, credential scope and no sensitive data. Lead captures verified
  field semantics using authorized bounded smoke, no API key or fee by default.
- Review source config disabled by default, shared durable budget before
  reads, leases, safe reader, exact source/category mapping and runtime role.
  Use explicit approval for each occurrence contract; no real source has one.
- C/Lead wire durable complete/direct/firstSeenAt/prior state + exact identity
  gate and detector, consent/owner/erasure/idempotency and no external delivery.
  Integration needs a separate tested PR; #24/25 remain held. No auto-merge
  or deployment.

All test payloads are clearly labeled synthetic. No external concert facts
are placed into tests or runtime fallback.

## Verification

Local Node 24.24.0, telemetry/AI/cron/Ticketmaster activation off.
`npm run lint`, `npm run typecheck`, `npm test` (26/26), all five CI Node
globs (156 tests: **151 pass, 0 fail, 5 opt-in isolated Neon skipped**) and
`npm run build` exited zero on final code. Eight new tests validate explicit
stable showing identity (including reschedule without catalog ID remapping),
approval/unsafe/missing identifiers, observation scope and proof mismatches,
exact performer/category, lifecycle contradictions, sale-open/price/stock
observations and ordinary extraction compatibility. These are not live data.

Local Playwright attempted (`npm run test:e2e -- --max-failures=1`); it could
not launch because Chromium headless-shell executable is absent. First test
blocked at launch, remaining 29 not run. No claim of local browser success.
Full browser suite must pass on exact PR head in GitHub Actions. No local or
remote production data reads or writes; no deployment actions initiated.
