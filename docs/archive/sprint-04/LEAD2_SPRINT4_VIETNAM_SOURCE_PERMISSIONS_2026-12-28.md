# Tech Lead 2 — Vietnam source permission and occurrence review (2026-12-28 ICT)

Owner took over Agent B's remaining task on PR #27, base `20354c30da17deaedcded26189e341ee305ac8d2`. This is a documentation/source-policy review and synthetic verification, not a legal opinion, a source license, a provider API smoke run, or approval to activate. **Zero live Vietnamese scheduled sources approved. HOLD**. The Principal Lead owns release and production configuration.

## Current first-party evidence and decisions

Review was performed against public documentation/indexed official pages, not live programmatically retrieved concert records. Reviewed public materials are not proof of written source-owner consent.

| Source | Confirmed from published documentation | Remaining decision |
|---|---|---|
| Ticketbox MCP | [Getting started](https://mcp.ticketbox.vn/) describes no-auth, read-only AI-assistant event search, event details and separate showing details. [Terms](https://mcp.ticketbox.vn/terms) limit use to discovery, warn against large-scale scraping/abuse, reserve rate limiting and do not warrant completeness/currentness. Contact `support@ticketbox.vn`. | Prioritize Ticketbox because it has an actual documented individual-show concept. Exact callable schemas, stability/namespace of showing IDs, class/SKU identity, numeric recurring quota and retention/display/derived notification rights are **unconfirmed**. Interactive discovery is not the same authorization as background ingestion. Do not call MCP, guess tool names or scrape the consumer site as a substitute. |
| VNSO | [Official contact](https://vnso.org.vn/en/contact), [ticket policy](https://vnso.org.vn/vi/chinh-sach-ve), [official example of changed performance](https://vnso.org.vn/en/dat-ve/subscription-concert-vol-188-12), [homepage](https://www.vnso.org.vn/vi). Organizer publishes performance metadata and schedule changes; purchase/refund policy is not an automated collection agreement. Contact `dnghvn@gmail.com`. | Ask for organization-approved structured feed and written repeated access/reuse terms. Do not treat a URL suffix, program number, or public calendar as a stable showing ID. No licensed machine-readable source identified. |
| HBSO | [Official contact](https://www.hbso.org.vn/lien-he.html) identifies organization office `hbso@hbso.org.vn`. First-party public program pages exist. | Ask for separately identified performance instances, exact supported URL/format and consent. No verified recurring ingestion license. |
| Ticketmaster | Existing disabled Singapore-only pilot: [Discovery documentation](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/). | Not evidence of Vietnam coverage; no new registry enrollment or key. |

No current provider-written approval, exact authorized Vietnam data feed, numeric approved cadence, robots verification, licensed retention/republication scope, or authoritative individual-show key was established. Do not interpret public access, robots allowance, a reviewed hostname or free discovery as grant of the whole above scope. No live payload, permission from a provider, or actual availability claimed.

## New protection on the deployed cron composition (code only)

- `POST`/unauthenticated/disabled behavior remains unchanged. The existing `GET /api/concerts/cron` composition supplies a server-only `authorizeCollection` gate to `runConcertSync`. A trusted, enabled source with no separate current attestation returns `SOURCE_COLLECTION_PERMISSION_MISSING` **before quota reservation or provider read**. Run bookkeeping may record failure; no source event is ingested. Empty/malformed/duplicate/expired config fails closed. The low-level fixture seams intentionally remain callable by trusted tests without this deployment configuration; any future live entry point must supply the same gate.
- New server-only `EVENTLINK_CONCERT_COLLECTION_PERMISSIONS` is absent by default (no sources); no actual environment or registry change. Require exact source ID, canonical HTTPS root URL, kind, opaque approval reference, canonical UTC expiry, explicit combined rights scope and at most five separately permitted same-origin exact detail URLs. A direct event has no detail URLs. Root and detail checks occur before the reader, including before DNS/HTTP; existing pinned-reader/robots/redirect/host checks still apply. Unexpected detail links mark the batch partial, not a new authorization. The gate does not verify a contract signature or confer rights; principal records only after provider consent, actual approved format, quota and retention compatibility are reviewed.
- During sync require the grant to cover the whole bounded collection window before quota reservation and again before provider reads; recheck expiration after reads and before each item write. For cron's queued work the same gate also restricts claim, aggregate blocked health and pre-fanout recheck; cap the soft fanout deadline at permission expiry. Existing registry enable and immutable showing-property approval remain separate. In-flight DB requests can still complete after a deadline. Disable DB source first to fence already claimed jobs when rights are withdrawn; remove collection and smart-notice config, stop cron as needed, review retention/deletion. Existing public historical catalog is not automatically purged on expiry; no rights-specific retention enforcement or automatic cleanup is introduced here.
- This config does not validate provider-specific numeric cadence or quotas. Before activation the operator must secure terms compatible with existing hard caps (up to six pages/12 HTTP reads per run incl. robots, 80 shared source operations per quota window, six-hour success cadence, failed-run backoff, five-minute crash lease recovery and manual admin replay). If a provider requires different bounds, implement and prove them before activation. The one-minute retry recommendation concerns local queue processing, NOT polling concert sources. No production config, scheduler, provider call, DB migration or data changed.

Hypothetical configuration SHAPE ONLY; use no real values until approved. Do not copy this example into a deployed environment:

```json
[{"sourceId":"synthetic-source","sourceUrl":"https://organizer.fixture.example.org/concert/one","kind":"event","detailUrls":[],"permissionRef":"synthetic-written-consent-reference","expiresAt":"2027-01-31T00:00:00.000Z","scope":"scheduled_read_store_display_notify"}]
```

## Individual-show identity review

The provider's immutable individual-show key must be tested for two different showings within one event, repeated performance names, reschedule, cancellation, and separate ticket classes. Obtain the documented stable namespace, value type (preserve zeros and case), unique scope, reuse policy, official showing URL, time zone, status taxonomy and category/SKU continuity. If provider showing IDs are numerical, an approved adapter must losslessly preserve the documented value type; do not guess from the UI, cast ambiguous types or use a slug. Ticketbox advertises showing detail but this does not establish durable IDs or actual ID field names. VNSO/HBSO have no verified machine identity contract. Keep current event_/offer_ algorithms unchanged and separate explicit occurrence gate; no title-only or cross-provider correlation.

New synthetic regression exposed a same-title/time/location canonical catalog ID collision: different typed occurrence candidates could be silently merged. Collector now uses private candidate hints solely to **quarantine a conflicting group** with `CONFLICTING_CONCERT_OCCURRENCE_ID`; even inline listing candidates can detect a conflict but cannot certify a showing or trigger smart notices. Other unrelated observations may survive. Existing identity proof remains complete direct singleton + approved property on exact URL. This is conservative, not a new catalog ID algorithm. If different IDs appear on separate runs or a provider omits identifiers, legacy catalog collisions are still possible; do not enroll such sources without a source-specific catalog-key/migration plan. Cross-source or changed-URL identity is still unsupported.

## Permission request draft — Ticketbox (Vietnamese)

To: support@ticketbox.vn
Subject: Xin xác nhận phạm vi sử dụng dữ liệu sự kiện cho EventLink AI

Kính gửi đội ngũ Ticketbox,

Tôi đang phát triển EventLink AI (https://github.com/dinhvien04/EventLink_AI), công cụ giúp người dùng khám phá sự kiện âm nhạc tại Việt Nam và nhận thông báo theo dõi thông tin vé. Tôi đã đọc tài liệu MCP chính thức và hiểu rằng việc tra cứu theo yêu cầu khác với thu thập tự động định kỳ.

Xin Ticketbox xác nhận bằng văn bản liệu dự án có thể thực hiện một thử nghiệm đọc tự động quy mô nhỏ qua giao diện chính thức, lưu có giới hạn thông tin công khai về sự kiện/suất diễn/hạng vé, hiển thị thông tin có dẫn nguồn và gửi thông báo khi dữ liệu thay đổi hay không. Không yêu cầu đặt chỗ, mua vé, dữ liệu tài khoản, thanh toán, thông tin cá nhân hay truy cập giao diện không công khai.

Nếu được phép, mong Ticketbox hướng dẫn: API/MCP và schema chính thức; tần suất/hạn mức, danh sách trường được lưu/hiển thị, thời hạn lưu kể cả lịch sử và thông báo, cách trích dẫn/thu hồi quyền; ID bất biến của từng suất diễn qua thay đổi lịch, ID hạng vé, múi giờ và ý nghĩa trạng thái mở bán/tồn vé. Dự án sẽ không bật thu thập định kỳ trước khi nhận xác nhận và thực hiện đúng giới hạn được cấp. Nếu không cho phép, xin chỉ dẫn phương án tra cứu tương tác phù hợp.

Xin cảm ơn đội ngũ Ticketbox.

(Prepared draft; provider response is not yet documented here. No assumption of consent.)

## Release checklist

- [ ] Provider written grant for exact scope, approved transport/URLs, schema, rate/freshness, retention/derived display/notifications and revocation.
- [ ] Provider exact individual-show ID field and reschedule/ticket category semantics independently verified.
- [ ] Exact approved-source smoke and repeated idempotency verification in isolated environment within approved limits; no actual purchase/PII.
- [ ] Attestation approved by principal; configure disabled registry entry, rights, runtime/notice gates and retention including public catalog/evidence/history/queue.
- [ ] Principal review and approved rollout/rollback, source schedule, production role and health. Do not enable flags/cron/production collector now.

## Local verification (source-permission candidate)

Reproduced two failures before fixes: authenticated cron invoked the collector for a trusted/registered source with no separate grant (calls 1 instead of 0); differing showing IDs with identical legacy catalog key were merged (complete=true). Both pass following the changes. Focused 36/36 synthetic tests passed; complete Node fixture run **190 total, 181 pass, zero fail, 9 opt-in live Neon skipped**. Lint, Next type generation/TypeScript and production build all exit 0. Queue test additionally verifies no claim or notification while consent to recurring collection is absent despite valid occurrence approval. Exact-head GitHub Actions/Playwright and Preview results to be recorded in the PR discussion after push. No new live Neon or provider test.
