# Sprint 4 / #12 — Smart concert notifications

Base main: `6df156b85edd6ab97629e4200f6f9237281a7b90` (Round 3 integration). Scope: detection, API and web inbox; no migrations, persistence implementation, source collection, scheduler, Cloudflare, email or SMS.

## Integration handoff to Agent C / Lead 2

Proposed before persistence in [#7](https://github.com/dinhvien04/EventLink_AI/issues/7#issuecomment-8146990052) and [#12](https://github.com/dinhvien04/EventLink_AI/issues/12#issuecomment-8146991581). C was paused per issue discussion; acknowledgment and durable binding are pending. The additive, typed contract is `src/contracts/notifications.ts` + `src/server/notifications/port.ts`. Nothing in this branch writes a new store. Existing /api/watchlist and its repository/queue remain unchanged.

C/Lead needs to implement and review these requirements before enabling smart mode:

- Derive `ConcertNoticeSnapshot` from committed, direct, complete, reviewed collector observations: exact source ID/URL, stable provider occurrence identity, original first-seen timestamp, observation timestamp, Event and verified performer/sale metadata. Never infer stable occurrence from fuzzy title or a hash of artist name. Event IDs can change across dates; without a proven continuity key do not infer rescheduling.
- Adapt existing ticket history into `NoticeOfferHistory` retaining source ID/URL, exact stable occurrence/event/offer/category, time, direct and complete flags, evidence, currency, price range and inventory. Public history omits source ID; don't reconstruct it from guesses. Include latest relevant prior row, even when unknown or incomplete; do not skip unknowns.
- Implement the `SmartNotificationStore` methods and bind via `configureSmartNotificationStore` in the server composition root only. `list` includes both legacy and smart rows, max 50 newest, actual unread total. No duplicate delivery inbox for old notifications. Artist follows: max 30, exact NFC/case/whitespace normalization while retaining accents; default disabled unless explicitly followed. All nine preferences start disabled; persist explicit timestamped consent and opt-out.
- `enqueueEligible` must use owner-scoped transactions (active, unexpired, not erased workspace, matching enabled watch/artist, per-kind opt-in, original watch consent flags, consent no later than observation). Recheck at insert time, using `recipientEligible` as policy, and use unique (owner, candidate key) for idempotent delivery, bounded fanout with safe cursors/retries. Erase/expire all new personal data with the existing workspace; never expose owner IDs or queue internals. No retroactive backfill after consent is granted. Do not enqueue on invalid or partial observations.
- Lead/C must call `processConcertNotices` after a verified committed observation with provenance and immediate prior data; no scheduler changed here. This service does not poll or send notifications on its own. No approved live sources existed in the Round 3 handoff; enable only on independently approved sources. Test data intentionally uses synthetic reviewed hosts.

## Evidence and triggers

Current observation must be near processing (within two minutes), fresh official organizer/authorized seller evidence from the exact configured trusted HTTPS source. Exact event identity and precise timestamp are mandatory. No inferred availability from a purchase button, omitted inventory, missing event, secondary/search snippets, partial fetch, ambiguous evidence or unverified price.

| Kind | Trigger |
| --- | --- |
| ARTIST_CONCERT_NEW | First observed future concert in the catalog, exact verified performer name and no cancellation/postponement; not a claim about publication time |
| SALE_UPCOMING | Round 3 verified sale window start, strictly in next 24h, deduped per occurrence/start |
| SALE_OPEN | Previous exact verified upcoming offer and now explicit in-stock/limited availability after known start |
| PRICE_CHANGED | Same source/occurrence/event/category/offer and currency; prior/current explicitly verified min/max differ |
| CONCERT_RESCHEDULED | Explicit EventRescheduled and verified start date change with stable continuity |
| CONCERT_POSTPONED / CONCERT_CANCELLED | Explicit lifecycle state changed since valid prior observation |
| TICKET_SOLD_OUT / TICKET_REOPENED | Exact prior verified available → explicitly sold out or vice versa |

Candidates carry deterministic SHA-256 keys, event and prior event IDs, relevant offer/artist, old/new factual values, observation timestamp and bounded source evidence. Only artist-new alerts use artist follows; the other types require matching enabled event/offer watch; release types require watch notifyRelease and remaining changes notifyStatus. Candidates are not delivery receipts.

## API/UI

`GET /api/notifications` — no cookie: `no_session` with no workspace created, no fabricated count. Valid workspace with no durable smart adapter: `legacy`, actual existing inbox, capped at 50 (count labeled partial when truncated), null detailed settings. Configured durable adapter: `smart`, exact unread total plus settings/follows. Session scope and quotas reuse existing workspace middleware; a stale cookie follows existing session renewal policy.

`PATCH /api/notifications` — exact bodies `{action:"read",id}` (existing read path or C adapter), `{action:"preference",kind,enabled,consent:true}`, `{action:"artist",name,enabled,consent:true}`. Last two return 503 when C is unavailable. Server derives owner; rejects extra fields, cross-origin requests and arbitrary enqueue. Receipt returned only after persisted read. `POST` body `{action:"start",consent:true}` explicitly starts settings workspace; never opts into any type. No browser-callable detection/queue route.

Global bell shows server count, accessible native dialog, unread filter, source evidence link, timestamp and read action; only shows actionable opt-in settings/artist follows when smart storage is available. Legacy state is explicitly labeled, no fake successful toggles. In-app only. No tracking or third-party requests added.

## Verification and remaining gate

Tests exercise extractor-derived synthetic cases for all nine kinds, failure-closed evidence, owner/consent policy, deterministic keys, real existing SQLite inbox/erasure, test-only store contract and browser notification UI fixtures. Local browser binary may be unavailable; GitHub Actions is the browser execution gate. This branch is not a production activation: C must acknowledge contract and deliver repository/queue/migrations, Lead must wire verified post-commit processing, and source approval is mandatory. Keep #12 open and do not merge without Lead review.
