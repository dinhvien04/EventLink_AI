# EventLink AI — Tech Lead #2 status and handoff
Date: 2026-12-28 (Vietnam time). Scope: the **EventLink_AI** repository, not the separate legacy UniAgent AI deployment.

## Verified starting point

- Main at `c72591a0a2bad0cbc4c95ec78d6e7c6a627ad3ed` (9 prior commits). Read all tracked files (94); original file hashes match the pinned Git tree. No open PR at the time of review. [Issue #1](https://github.com/dinhvien04/EventLink_AI/issues/1) is the current integration handoff.
- Active requirements: PROJECT_PLAN.md, Code for Humanity. UI_UX_PLAN.md is explicitly superseded. Do not reuse the older UniAgent application or its deployment.
- A: Next.js App Router/React UI, VI/EN, six primary screens, contracts, client validators, mobile/accessibility fixtures; published in `24478a3` after scaffold `1851b2a`. Event detail currently depends on tab sessionStorage; not a cold direct-link detail API. No real UI acceptance claim.
- B: `5a70b34` provides server search adapters (Serper/Tavily/Exa), bounded reading, evidence extraction, SSRF protection, strict verification and tool definitions. The public HTTP controllers still call EventService directly instead of the persisted gateway: this is **P0** for B. Shared retrieval quotas and cold-start catalog are not effective on every entry point until B wires the gateway. No provider credentials or real event results verified here.
- C: `899ed7a`, `7271849`, `c72591a` provide workspace data access, Neon adapter, migrations, planner/impact, session authorization, watch notification inbox, shared event gateway, unified tools and authenticated cron route. C's handoff reports 52 local + 2 live Neon opt-in tests; that earlier live result is not a new test by Lead #2.
- Neon connector: project EventLink AI, PostgreSQL 17, primary/default `main` branch ready. Read-only information_schema query returned the 10 expected workspace tables (events, evidence, offers, sessions, quota, impact, watches, watch_targets, watch_changes, notifications). No application rows or credentials read or modified, and no production migration/guard table created.
- Vercel authenticated Hobby team: no EventLink project found by repo/name or team project listing. A separate project named uniagent-ai exists; do not edit/deploy to it. No EventLink production URL or deployment verified.
- Cloudflare: account readable; no AI Gateway returned; existing Worker named uniagent-ai-public-quota is outside scope. The live model catalog includes function-calling native Workers AI models (e.g. `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, `@cf/google/gemma-4-26b-a4b-it`). Billing/subscriptions read is forbidden (billing:read not granted), so no live inference, paid service, resource creation or subscription change was attempted. Model metadata is not an inference test.

## Task L2-01: Assistant backend

New Lead-owned files only: `src/server/ai/{workers-ai,assistant,controller,deadline}.ts`, `src/app/api/assistant/route.ts`, `tests/ai/assistant.test.ts`. Existing A/B/C source, contracts, dependencies, migrations and root config untouched.

Implemented:
- POST /api/assistant with the v1 AssistantRequest/AssistantResponse envelope; bounded history/body, locale and constraints, same-origin guard, trusted session and cookie propagation.
- Native Workers AI OpenAI-compatible REST transport; explicit opt-in + explicit native model ID, fixed destination, no redirects, sanitized errors, 512 output-token limit, 9s inference timeout. No hardcoded token or model default.
- One C integrated runtime per authenticated request, maximum two inference rounds and four tool executions, 24s request deadline (~30s UI timeout). Existing tool itself may finish a bounded operation after HTTP cancellation; no additional tool or model round is started.
- Charge durable global daily inference reservations (20) plus pseudonymous day-scoped per-session reservations (6) before every model request, fail closed without DB; no automatic refund or retry. Existing scheduled quota cleanup purges old daily buckets. These are request counts, not a guarantee of account-wide Neuron/currency costs. Never set provider billing limits blindly.
- Source-linked cards and localized answer are constructed from actual tool results, not freeform model text or invented links; the model selects tools and can use compact normalized results on the next round. If no tool result exists, response asks for clarification or indicates failure. It is a conservative tool-first vertical slice, not a general free-form conversational chat. Private get_watchlist is not registered with the external model; use the direct UI. Watch proposal does not create records; no model write tools. Calculator numeric inputs must appear literally in user turns or typed budget filter, and derived measurements are estimates, not observed fact; grouped/shorthand amounts may need plain digits. Page excerpts are labeled unverified and withheld from model context.
- No model call occurs until explicitly enabled. Inference provider will receive user-entered chat/constraints and compact public tool summaries when enabled. Lead/A should add a concise privacy notice prior to public activation.

## Verification (Lead #2, local)

Node 24.24.0. Retrieved the exact GitHub snapshot through the connector because direct Git clone failed TLS certificate validation; no TLS bypass. `npm ci` from original lockfile. `npm run lint`, `npm run typecheck`, and `npm run build`: PASS, build includes dynamic /api/assistant.
`node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`: **61 tests, 59 pass, 0 fail, 2 skipped** (live opt-in Neon tests). Seven Lead #2 tests include validation, configuration and transport, real session/SQLite quota with cookie, tool provenance, private/write tool exclusion, numerical input guard and cancellation. No real provider or inference calls. Direct local HTTP smoke attempted, but Next start hit runner OS network-interface error and localhost was unavailable; controller tests use Request/Response and are not network/browser E2E. No browser E2E rerun in this task. Existing root npm test runs only the UI suite; coordinate A for universal scripts or use separate CI.

## Activation checklist (only after B/Lead coordinate)

Server-only secret/settings names (never commit values):
- DATABASE_URL (pooled Neon), WORKSPACE_DB_PROVIDER=neon.
- CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_API_TOKEN (scoped Workers AI inference), EVENTLINK_AI_MODEL (native tool-capable model verified for VI/EN and free tier), EVENTLINK_AI_ENABLED=1 **only when approved/configured**.
- SERPER_API_KEY / TAVILY_API_KEY / EXA_API_KEY as approved; reviewed organizer and authorized seller exact host lists from B README. Provider-side hard budgets required.
- CRON_SECRET (random >=32 chars); WATCH_CRON_ENABLED=1 only after quotas wired and production checks. For Hobby Vercel use daily authenticated cron, not realtime claim.
- Model API: https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/ ; pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/ . Confirm exact model/pricing/free plan in account before actual inference.

## Remaining work / owners

| Priority | Owner | Work / acceptance |
|---|---|---|
| P0 | B | Replace direct search/verify controllers with C gateway, map quota/DB errors, preserve persistence IDs/warnings. Re-test cold-start event/official refs and quota globally. |
| P0 | Lead | Confirm account free-tier/billing and model ability; configure scoped env via secret store, real bilingual model tool-call smoke, real provider retrieval + official allowlists, no fake citations. |
| P0 | Lead | Create/connect **new EventLink** Vercel project, only after readiness; deploy latest tested commit, set server-only env, test API/auth/limits and production UI. |
| P0 | A + Lead | Event detail cold-start support coordination, persistence warning UX, privacy notice, transcript/assistant limitations; test VI/EN, mobile, low-end and accessibility (manual screen reader). |
| P1 | Lead/C | Enable authenticated daily cron after quota integration, smoke invalid auth + real scheduled run, verify in-app alert/notification and no external delivery claims. |
| P1 | Lead/A | Full CI checks for AI, B, C, UI and browser; user acceptance with consent and honest impact documentation. |
| Submission | Owner/Lead | Organizer eligibility/AI disclosure clarifications, video, final README, real demo and submission. |

Do not close Issue #1 until each owner's remaining integration and production acceptance is confirmed. Re-read latest main before any new work, use scoped commits/no force, and append a new dated handoff or issue comment. Do not overwrite another AI's files or change the older UniAgent project. 

## Task L2-02: CI and local browser/HTTP acceptance

After L2-01 was published at `48f0ee8fa2126187e3d19f6a297ae0c5eebd2f9f`, added `.github/workflows/eventlink-ci.yml`. It runs on main push, PR and manual dispatch; read-only repository permissions, bounded timeout, stale-run cancellation, Node 24 + original lockfile, all five test directories, build and Chromium browser fixtures. Explicitly disables AI and watch cron, no production credentials or paid calls, no deployment operation. No change to Agent A's package scripts/lockfile.

Local validation:
- YAML parses; assertions verify triggers, read-only permissions, all test globs and disabled AI/cron.
- Lint, typecheck, production build and combined unit suite again PASS: 59 passed, 2 live Neon opt-in skipped, 0 failed.
- Browser fixture suite: **9/9 PASS**, including axe, desktop/mobile, language, consent, failure and source trace paths. Built-in distro Chromium wrapper lacked its executable; installed an ephemeral independent Chromium npm package outside repository and reran using PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium. No lockfile/package changes. These tests do not prove live AI or providers.
- Local HTTP smoke using explicit loopback hostname and running server/client in the same runner: GET /assistant 200; POST /api/assistant with AI disabled 503 SERVICE_UNAVAILABLE; malformed history role 400 BAD_REQUEST. This supersedes the earlier local-network blocker.
- GitHub-hosted CI status must be checked in Actions following publication. Do not assume that the workflow ran merely because its file exists.

Remaining production gates still apply. Live inference, provider search, public deploy and cron activation are not verified. 
