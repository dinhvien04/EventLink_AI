# Agent A — Round 2 workspace privacy & notification read state (2026-12-28 ICT)

[Issue #5](https://github.com/dinhvien04/EventLink_AI/issues/5). Synced main at `4b3700b9` before implementation. Work is on scoped branch `agent-a/issue-5-workspace-privacy` for Lead review, not a direct main push or merge. Only UI components, UI-specific request/cache/read helpers, styles, UI tests and this handoff changed. No shared contract type edits, backend/DB/AI controller changes, deployment or dependency changes.

## Delivered

- Global bilingual **Workspace privacy / Quyền riêng tư** control in the shared footer. Native modal provides explicit consent, warns irreversibility, identifies server-erased data (private watches, in-app notifications/read status, saved resource-impact records, session and linked quota counters), current-tab cache/chat/forms, and preserved public catalog, other users, shared quotas and any AI-provider-held data. Local chat clear remains distinct. No action on open/cancel/Escape; confirmation disabled until consent.
- Calls existing `DELETE /api/impact/workspace` with JSON `{"consent":true}` and same-origin credentials. Only success envelope `{ok:true,data:{deleted:true}}` authorizes local cleanup. Failures, malformed/false confirmations and retries preserve existing client data. Cancel is intentionally unavailable while deletion is in flight because the server may already have committed it.
- Frontend request lifetime gate aborts earlier requests at explicit confirmation, blocks new ordinary requests while deletion runs, and rejects stale-generation results even if a mocked fetch ignores abort. On failure the gate reopens; on confirmed success it stays sealed until a fresh document. Clear only EventLink retrieved-event session cache, unmount current page (including chat, watchlist and impact/planner state), preserve language/data-saver preferences. No immediate watchlist/impact refresh that could create a new workspace. Return to Discover performs a clean navigation; browser-storage failure is disclosed separately.
- Inbox shows unread count, per-notification Read/Unread badge, read timestamp, and **Mark as read** only for unread notifications. PATCH `/api/watchlist/notifications` body `{"id":"<notification id>"}`; actual success is `{ok:true,data:{notification:{id,readAt}}}`. Validate exact requested ID and parseable timestamp; apply only that row after confirmation. Failures/mismatches leave unread, expose retry; refresh/mutations serialized by disabled controls. No optimistic read or fabricated success.
- Contract discrepancy: the existing PATCH is one-way mark-read (idempotent, server `COALESCE(read_at, now)`); no supported mark-unread or `read:false` operation. UI reflects both states but does not invent reversal. UI-specific helper only; any mark-unread endpoint would need Lead/C agreement.
- Current-tab erasure prevents stale responses from that document from restoring UI/cache. No promise to clear memory in other already-open browser tabs, non-EventLink storage, provider retention, or cancel a request already executing on the server. Backend deletion/owner isolation and handling concurrent server operations remain server responsibilities; C's handoff identifies Lead's inference-quota race/adoption gate.

## Verification (actual)

| Check | Result |
|---|---|
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm test` | 15/15 PASS |
| Full Node globs (`tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`) | 77 passed, 0 failed, 5 skipped (opt-in live disposable Neon) |
| `npm run build` | PASS |
| Chromium Playwright `npm run test:e2e` | 19/19 PASS (14 prior, 5 new) |
| Axe WCAG 2/2.1 A/AA | No reported violations across Discover, detail, assistant and mobile privacy dialog |

New labeled fixtures cover mobile layout, bilingual copy, keyboard Escape/cancel and focus restoration, explicit consent, 503 and false/malformed erasure confirmations, retry/success, local draft/cache preservation until success, preference preservation, pending cancel prevention, stale assistant response rejection, no post-erase private refresh, PATCH failure, mismatched ID, successful read state and refresh. Unit tests also deliberately ignore AbortSignal in a mocked old fetch to verify generation rejection. Axe is automated coverage, not certification.

Actual local server smoke with blank database URL, AI/cron disabled and **no session cookie**: DELETE without consent returned 403 CONSENT_REQUIRED; consent:true returned 200 with deleted:true (anonymous no-op, not proof of deletion of live data); PATCH without storage returned 503 WORKSPACE_UNAVAILABLE. Existing backend test suite verifies isolated storage behavior. No real provider, live/production record, credentials or production settings accessed; live Neon/provider/cron and manual full accessibility review remain outside scoped frontend testing.
