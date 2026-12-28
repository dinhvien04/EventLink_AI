# Search and evidence integration — Agent B

This module is server-only and uses the shared `src/contracts/eventlink.ts` contract. There is no live fixture fallback. It does not configure deployments or secrets. All test events are synthetic and explicitly labelled.

## Lead setup

Environment variable names only (server-side secrets/settings, never NEXT_PUBLIC):

- `SERPER_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`: any configured provider is enabled, in this order. No key means it is skipped. Serper organic search, Tavily basic search without answer/raw content, Exa lite search without paid content extraction. See https://serper.dev/, https://docs.tavily.com/documentation/api-reference/endpoint/search and https://exa.ai/docs/reference/search for current API/pricing; lead must confirm actual allowance and billing configuration with each provider.
- `EVENTLINK_OFFICIAL_ORGANIZER_HOSTS`, `EVENTLINK_AUTHORIZED_SELLER_HOSTS`: comma-separated **exact HTTPS hostnames** reviewed by lead as genuine event organizers or authorized ticket sellers. No wildcards, no arbitrary client-selected domains; review the specific source's ownership and scope before adding. Include www and non-www separately if applicable. No default trusted hosts. A search result, self-claimed official badge or generic link cannot establish authority. Unreviewed source pages can be discovered but have `officialUrl=null`, unknown price/status/accessibility and evidence limitations. Hosts with user-generated pages must not be blanket trusted. Review and maintain this list; not a universal source-authorization service.
- `EVENTLINK_REQUESTS_PER_MINUTE` (default 20, max 120), `EVENTLINK_PROVIDER_CALLS_PER_DAY` (20, max 100 per provider), `EVENTLINK_PROVIDER_CALLS_PER_MONTH` (200, max 1000 per provider). Zero disables the corresponding budget. Conservative call budgets are not exact currency billing caps; provider rates/credits may change. Configure provider-side hard spending caps/free plan, and replace local counters with shared durable quota before enabling multi-instance public production. No automatic purchase or upgrade code.

## APIs and tool entrypoints

- `POST /api/events/search` — `SearchEventsRequest`; returns `ApiResponse<SearchEventsResponse>`.
- `POST /api/events/verify` — `VerifyTicketRequest`; returns `ApiResponse<VerifyTicketResponse>`. Credentials are not accepted. A missing configuration yields a typed unavailable error for search; untrusted/ambiguous/unavailable verification remains UNKNOWN. Use status and warnings, never assume UNKNOWN means sold out.
- Lead imports `searchEvents`, `verifyTicketAvailability`, `findOfficialSource`, `readWebpage`, `compareTickets`, `eventToolDefinitions`, `executeEventTool` from `src/server/events/index.ts`. Tools: `search_events`, `read_webpage`, `find_official_source`, `check_ticket_availability`, `compare_tickets`. Function definitions use OpenAI-compatible nested `.function`; adapt to the exact Workers AI model format. `executeEventTool(name, arguments)` validates every argument; it throws safe typed input/retrieval errors, not raw upstream content. Lead must cap model calls/iterations, catch safe tool errors and treat every web-derived field as untrusted data. No model/network inference is invoked by this module itself.
- `read_webpage` returns only a bounded sanitized excerpt with `untrusted:true`. Reject private/non-HTTP(S) URL targets and redirect downgrades; DNS resolves public IPv4 only and the validated address is pinned to the socket. No cookies, login, access-control bypass, JS rendering or challenge solving. Server runs on Node.js (Next.js route runtime); **not directly portable to an edge Worker lacking Node network/DNS APIs**. Keep this service on Node and bridge through authenticated backend requests for external Worker deployments.
- Search uses 5-minute 128-entry provider-result cache; no cached inventory used in verification. Provider fallback depends on usable event extraction, not just response count. Max 3 paid search calls, 12 HTTP reads across sources/robots/redirects, 25-second request deadline, per-provider 6-second and per-page 8-second timeouts. Review provider quotas and monitor per deployment; counters and caches are process-local, not guaranteed persistent/distributed. Public demo global process rate limit is not an authenticated per-user limit.
- Calendar date filters are inclusive local `YYYY-MM-DD`; use known local date only. Exact timestamps are UTC; date-only values intentionally return null time. Vietnam-local unstated offset used only for known VN locations; no guessed city, date, ticket capacity, or accessibility. `maxBudget` is VND; ambiguous or foreign currency does not pass except explicitly free. Search is conservative: reads structured Event JSON-LD, event-specific metadata and simple explicit labels. Many dynamic/blocked pages or pages without event-specific markup will remain unknown or be excluded, not fabricated. Only reviewed sources may certify prices, accessibility, or status. Open registration/sales, explicitly named inventory, sold-out, release and ended states remain distinct. The user must refresh a chosen category; discovery downgrades available inventory to unknown until rechecked. A reviewed page can still be wrong; live stock may change immediately.
- Event IDs are deterministic, but ID-to-URL navigation is an ephemeral 30-minute 512-entry reference cache. Agent C/lead should persist the reviewed source URL with a watch and pass both `eventId` and `officialUrl` for durable scheduled checks; missing/mismatched identity is unknown. Different sessions, ambiguous identities and conflicts are not merged indiscriminately.

## Local checks

```sh
node --experimental-strip-types --test tests/search/*.test.ts tests/events/*.test.ts
npm run typecheck
npm run lint
npm run build
```

Root test script is owned by Agent A; include these test directories in CI with lead coordination. Fixture integration tests exercise HTTP controller handlers and fake provider/page boundaries; they do not prove a live provider, DNS-to-public-page fetch, Cloudflare Workers AI, production deployment, actual availability, price or accessibility. Lead must supply keys, reviewed hosts, distributed quota and production acceptance checks before making real-world claims.
