# Shared API contract v1

Canonical definitions: `src/contracts/eventlink.ts`. This is the scaffold for agents B, C and lead to consume, not implementation of backend endpoints. In keeping with PROJECT_PLAN.md §9, coordinate incompatible edits with the lead.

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
