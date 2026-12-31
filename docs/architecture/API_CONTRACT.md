# Shared API contract v1

Canonical definitions live in [the shared TypeScript contract](../../src/contracts/eventlink.ts). Check the [implemented routes](../../src/app/api/) before changing request or response types. Older planning notes are historical.

- All endpoints return JSON `{ "ok": true, "data": ... }` or `{ "ok": false, "error": { "code": "...", "message": "..." } }` and appropriate HTTP status.
- UTC ISO timestamps, nullable unknown factual fields, no invented prices/availability/accessibility; evidence attached to claims. No tokens in JSON.
- POST requests use JSON content type. Use same-origin session cookie authorization for personal records. Frontend never sends raw provider keys or owner IDs.
- `DELETE /api/watchlist?id=...`, `PATCH /api/impact?id=...`, `DELETE /api/impact?id=...` use URL query id; PATCH body is ImpactInput. GET responses are typed list wrappers, POST responses are typed record wrappers.
- Planner supplied costs use basis user_recorded or unknown; backend marks sourced estimates/verified amounts accordingly. Incomplete totals return null plus partialTotal and unknowns.
- Ticket AVAILABLE_VERIFIED needs authorized explicit evidence. UNKNOWN is not equivalent to sold out, closed or free.
- Suggested actions are typed proposals; creating a watch requires explicit user consent.
- Frontend does not implement server routes or provision infrastructure. No mock data is presented as live.

| Method | Path | Request | Success data |
|---|---|---|---|
| POST | /api/events/search | SearchEventsRequest | SearchEventsResponse |
| GET | /api/events/[id] | URL-encoded event ID | EventDetailResponse |
| POST | /api/events/verify | VerifyTicketRequest | VerifyTicketResponse |
| POST | /api/assistant | AssistantRequest | AssistantResponse |
| POST | /api/planner | PlannerRequest | PlannerResponse |
| GET | /api/watchlist | — | WatchlistResponse |
| POST | /api/watchlist | CreateWatchRequest | CreateWatchResponse |
| DELETE | /api/watchlist?id=… | — | DeleteResponse |
| GET | /api/impact | — | ImpactListResponse |
| POST | /api/impact | ImpactInput | ImpactResponse |
| PATCH | /api/impact?id=… | ImpactInput | ImpactResponse |
| DELETE | /api/impact?id=… | — | DeleteResponse |

## Additive catalog and privacy contract (Agent A/B/C, 2026-12-28)

- GET `/api/events/[id]` returns `{ok:true,data:{event:Event}}` for a canonical, persisted event; the returned ID must equal the requested ID. Typed 400 means invalid ID; 404 means absent from the catalog; 503 means unavailable. A non-JSON route response is not evidence of absence. The client always looks up a direct link; cached retrieved data is labeled historical and cannot authorize new watches.
- Search and assistant may add `persistedEventIds: string[]`. An omitted list means unknown; an empty list means no IDs confirmed by this response; included IDs confirm catalog persistence, **not** current stock or guaranteed alerts. Missing IDs in a supplied list are unconfirmed. `CATALOG_PERSISTENCE_INCOMPLETE` is a partial-persistence warning. A successful detail lookup separately confirms catalog presence.
- Watchlist may add `notifications: WatchNotification[]`. The only supported channel/status are `in_app`/`stored` (not proof of external delivery). If omitted, the inbox is unavailable/unknown, not empty. No email, SMS or real-time promise. Explicit consent and server confirmation are required for creating a watch.
- Assistant history is bounded to newest complete pairs: at most 12 items, each <= 2500 characters, total <= 14000, message <= 2000, serialized JSON <= 24576 bytes. Chat, search constraints, and compact public tool outputs may be sent to the configured inference provider; never submit credentials or sensitive information. Clearing client chat does not assert remote data deletion.

## Public discovery routes · Sprint 7

| Route | Data and limits | Handler |
|---|---|---|
| GET /api/catalog/events | Read the current page of reviewed events. Preserve filters with the opaque nextCursor. A snapshot is not a live ticket check. | [Catalog](../../src/app/api/catalog/events/route.ts) |
| GET /api/concerts | Read items with their nested event and optional continuation. | [Concerts](../../src/app/api/concerts/route.ts) |
| POST /api/catalog/map | Send bbox in west, south, east, north order. Limit 1–20. Use a JSON body, never a location query string. | [Map](../../src/app/api/catalog/map/route.ts) |

An empty page is different from map unavailability (503). Keep the catalog list usable when the location layer fails. Respect 429 backoff. For the precise filter and cursor checks, see [map parameters](../../src/server/db/catalog-map.ts).
