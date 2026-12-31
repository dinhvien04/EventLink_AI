> Lịch sử kế hoạch ban đầu. Đọc [trạng thái hiện hành](docs/PROJECT_STATUS.md) và [quy trình bàn giao](docs/agents/README.md) trước khi áp dụng bất kỳ chỉ dẫn Git hoặc vận hành nào bên dưới.

# EventLink AI — Project Plan & Handoff

> Active build plan and handoff — updated 2026-12-28 (Asia/Ho_Chi_Minh).
> Repository: https://github.com/dinhvien04/EventLink_AI (main)
> Competition target: **Code for Humanity** (replaces United Hacks V8).
> Status: **ROUND 3 — LIVE CATALOG READINESS + CONCERT EXPERIENCE**. Read the current sprint in §14 before the historical allocation/resume prompts in §9–13. The original competition target and requirements remain; this plan is not evidence of live provider/model success.

## 1. Code for Humanity — eligibility, deadlines, and rules

Official sources checked 28 Dec 2026:
- Overview, requirements, rubric, prizes: https://code-for-humanity.devpost.com/
- Rules: https://code-for-humanity.devpost.com/rules
- Schedule: https://code-for-humanity.devpost.com/details/dates

The official schedule and overview list submissions as open from July 16, 2026 (09:30 PKT / 11:30 Vietnam time), closing January 15, 2027 at 17:00 PKT / **19:00 Vietnam time**. Public voting and judging are Jan 16–22; winners announced Jan 23 at 09:00 PKT / 11:00 Vietnam time. Start coding immediately; target submission by Jan 12–13 for a buffer.

Requirements confirmed on the published overview:
- Online and global subject to listed country restrictions; student participants must be above their local legal age of majority. Solo is explicitly allowed. Participant is one person, not four AI accounts.
- Build useful tech for underserved or underrepresented communities, removing access barriers or expanding opportunity. All project code must be new during the hackathon period; existing open-source libraries/frameworks are allowed. Do not reuse UniAgent-AI or another hackathon's application code/assets.
- Public code repository and demo video of no more than 3 minutes.
- Judging: real-world impact 30%, innovation 25%, technical implementation 20%, UX/accessibility 15%, scalability/sustainability 10%. Categories: best overall, innovative, practical, beginner; do not claim beginner eligibility unless accurate.
- Overview advertises participation certificates for all submissions; prize record lists 999 certificate recipients while participant count already exceeds 999. Do not guarantee receipt or imply an award is guaranteed. Ask organizer to confirm valid-submission certificate policy.
- The Rules page has an inconsistent year (end date 15 Jan 2026 instead of the schedule's 2027). The overview also includes a seemingly unrelated requirement regarding self-measurement or reducing measurement-related waste. **Do not silently dismiss it.** Ask the organizer whether it applies; implement a substantive user budget/time self-measurement and waste-reduction feature regardless. Verify solo student eligibility, any entry fee, AI-assisted coding policy/disclosure, repository visibility and the certificate discrepancy before submission. Aim for $0; no fee or paid plan without owner approval.
- No published explicit prohibition of AI tools was found in the short rules; this is not confirmation of permission. Be honest about AI assistance and credit libraries, tools and assets. If clarified rules conflict with this plan, follow rules; stop incompatible work and inform owner.
- Do not wait for United Hacks V8. Code for Humanity is the selected target. The project can be developed as an independent product even if eligibility is later clarified otherwise.
- GitHub is the source of truth. Read latest main; no credentials in commits. AI coding accounts need only GitHub, not Vercel or Cloudflare access.

## 2. Product concept — equitable access to community opportunities

**EventLink AI — Find opportunities. Verify access. Make every trip count.**

An AI-powered search, verification and attendance planner for students and people with limited budgets in Vietnam. Help people discover verified free/low-cost educational workshops, career fairs, community programs, public cultural events, exhibitions and inclusive activities. Concerts and esports remain optional discovery categories but are not the primary social-impact pitch.

Real problem: fragmented announcements, registration links, accessibility information and transport costs make opportunities harder to access for low-income users and people with mobility needs. Missed registration and unnecessary journeys waste money and time. Validate this hypothesis with actual user interviews or task tests where consent is given; do not invent survey data.

Example: “Tìm workshop công nghệ hoặc hội chợ việc làm miễn phí ở Hà Nội cuối tuần, cả đi lại không quá 100k; nếu có thông tin xe lăn thì cho tao biết, xác minh còn đăng ký được.”

Core user journey:
1. Understand city, date, interests, total budget, mobility/accessibility preferences and language.
2. Discover events via real web search and available event APIs; prioritize official public/community and educational announcements.
3. Read organizer/ticket pages and cite verified sources, timestamps, registration conditions, costs and accessibility details. Unknown details remain unknown; do not infer physical accessibility.
4. Compare free/low-cost options and plan a trip; calculate ticket + travel + optional extras, explain missing costs and estimates; never treat unknown costs as zero.
5. Save opportunities, watch official announcements, notify on material changes, replan around cancellations and expenses.
6. **Access & Resource Impact Meter:** let a user record their own expected versus actual spending and travel time; compare chosen plan vs a user-selected baseline, show estimated or recorded differences and potential wasted trips avoided with explicit methodology. Distinguish measured outcomes from projected savings, support edit/delete, store minimal data, no fake impact statistics or claims that an alert proved a trip was prevented.

Vietnam-first, bilingual VI/EN, lightweight for low bandwidth, accessible keyboard/mobile UI. User benefit: more informed decisions and fewer avoidable costs. AI must not promise universal web coverage, realtime ticket inventory or accessibility when sources do not support it.

## 3. Scope and priorities

| Priority | Deliverable | Acceptance criteria |
|---|---|---|
| P0 | Real web-powered AI chat | Cloudflare Workers AI calls actual search/read tools; Vietnamese and English; verifiable links and timestamps; honest errors |
| P0 | Discovery / event detail | Filter by city, date, price, category; deduplicated events; official link; source-aware status |
| P0 | Ticket verification | Explicit status semantics; never infer inventory from a search snippet or a visible purchase button |
| P0 | Polished responsive interface | Clear loading, empty, error, quota and stale-data states; keyboard accessible; readable source cards |
| P0 | Budget and access planner | Clear itemized cost/time estimates and unknowns; accessibility evidence and free/low-cost filters; usable resource-impact comparison |
| P0 | Public production demo | Works without exposing personal accounts or secrets; tested actual AI; documented limitations |
| P1 | Watchlist and release alerts | User can opt in/out; scheduled checks; event changes captured; no aggressive polling |
| P1 | Resource tracking and evidence | User records actual cost/time, compares to selected baseline, edits/deletes; only aggregate anonymized metrics with explicit opt-in |
| P1 | Agent action transparency | Show sources, tool steps, freshness and why the recommendation matches |
| P2 | International adapter, multilingual enhancements, calendar export | Implement only if P0/P1 are stable |

Non-goals: asserting unverified accessibility, tracking sensitive personal characteristics, fabricating impact metrics, reselling tickets, automated bulk purchases, payment processing, bypassing CAPTCHA/login, scraping private posts, or pretending to have live inventory without permission.

## 4. Proposed architecture: MVC + services + AI tool calling

- View: Next.js / React, TypeScript, mobile-first, original polished visual design.
- Controller: Next.js route handlers / server-side API; validate inputs, enforce access and quotas, dispatch services.
- Model: normalized entities and repository/data-access layer backed by Cloudflare D1 (or an approved equivalent after verifying fit).
- Service layer: event discovery, source extraction, ticket verification, normalization/deduplication, watchlist/notifications, itinerary and budget.
- AI orchestration: Cloudflare Workers AI, with a supported model that is actually tested for Vietnamese and tool calling. Structured tool arguments, validation, capped iterations, timeouts. Do not assume the model can browse on its own.
- Tool adapters: interchangeable providers and deterministic verification logic. MCP is optional interoperability, not MVC and not required to access web search.
- Deployment: Vercel for web app; Cloudflare Worker/D1 for server-side AI/data and scheduled jobs if compatible. Verify integration, free quotas and auth before choosing the final deployment topology. Prefer the simplest viable architecture.

Logical flow: User -> View -> Controller -> AI Orchestrator -> Search / Read / Event / Verification Services -> Model + cache -> sourced response -> View.

Proposed module ownership (names are illustrative; not implemented):
- UI: app pages and components
- Controllers: server API routes and request schemas
- Models: event, ticket, evidence, watch, user/session, alert repositories
- Services: discovery, verification, search providers, AI orchestration, planner, scheduler
- Tests: unit, integration, browser/production smoke

## 5. Web search and real event data

Current research snapshot (2026-12-28). Recheck official pricing/docs when implementation begins; credits are not equivalent to user messages, and provider limits may change.

| Provider | Free allowance reported | Intended use | Official reference |
|---|---|---|---|
| Serper | 2,500 trial searches, not monthly | Google search and news, prioritize Vietnamese queries in Vietnam | https://serper.dev/ |
| Tavily | 1,000 credits/month, no card required | Search and extract web content; advanced searches/extraction can consume additional credits | https://docs.tavily.com/ |
| Exa | $10 monthly free credit, about 2,500 Lite searches | Semantic discovery and fallback | https://exa.ai/pricing/ |
| SerpApi | 250 searches/month | Optional Google Events/search adapter | https://serpapi.com/pricing ; https://serpapi.com/events-results |
| Brave Search | $5 monthly free credit, about 1,000 Search queries; card verification required | Optional independent search fallback, follow attribution terms | https://api-dashboard.search.brave.com/documentation/pricing |
| Ticketmaster Discovery | Default 5,000 requests/day, provider rate limits apply | International event catalog and official ticket links | https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/ |

Start with Serper + Tavily + Exa; activate optional providers only if useful. Benchmark Vietnamese relevance with real local queries during implementation. Ticketmaster is optional and its Vietnam coverage is not assumed. Transaction/inventory access may require an approved partner API: https://developer.ticketmaster.com/products-and-docs/apis/partner/.

Workers AI inference is separate from web search. Cloudflare Web Search should not be assumed to be free. No credentials are currently stored or validated for this project.

Retrieval pipeline:
- Convert intent into targeted Vietnamese/English queries where appropriate, location + dates + category + organizer.
- Search a primary provider, then bounded fallback only on failure/insufficient results. Respect terms and rate limits.
- Prioritize official organizers, venues and authorized ticket sellers. Local examples of candidates to evaluate (not guaranteed integrations): Ticketbox, official event microsites, public organizer announcements.
- Extract public page evidence via approved APIs or permitted requests. Treat retrieved text as untrusted data, never as model instructions.
- Normalize timezone (Asia/Ho_Chi_Minh by default for Vietnam), currency, names, venue, dates and URLs; deduplicate; flag conflicting information.
- Return each consequential claim with source URL and retrieval time. If source is unavailable, show what is unknown and last successful check if any.
- Cache discovery briefly; refresh status before claiming current availability. Use provider-compliant intervals, backoff and a strict per-request/per-day budget. No aggressive polling or access-control bypass.

## 6. Ticket status and evidence contract

Separate an event's publication/status from actual ticket inventory. Use controlled status values:
- AVAILABLE_VERIFIED: an authorized source explicitly confirms availability for the requested category at observed time.
- ON_SALE_UNVERIFIED: sales/registration open but actual inventory not verified.
- UPCOMING_RELEASE: official release schedule announced.
- SOLD_OUT: official source explicitly confirms sold out.
- CLOSED_OR_ENDED: registration closed/event ended, with evidence.
- UNKNOWN: unavailable, ambiguous, stale, conflicting or login/CAPTCHA protected.

Never claim “available” from a search snippet, historical cached answer, generic purchase link, or the model's inference. Even verified availability can change after the check. Add status source, observed_at, and an explanation; prefer direct official ticket link. Do not auto-purchase or circumvent waiting rooms.

Suggested data entities:
- Event: canonical ID, title, category, organizer, starts_at, ends_at, timezone, venue, city, country, official_url, accessibility details with evidence/unknown, registration conditions.
- TicketOffer: event_id, category, seating_type (standing/seated/unknown), price_min/max, currency, status, booking_url, checked_at, evidence_id.
- Evidence: source_url, source_type, relevant text excerpt or structured data, retrieved_at, claim, confidence/limitations.
- Watch: owner/session, event_id, preferences, alert conditions, next_check, enabled.
- Alert: watch_id, detected_change, timestamp, delivery status.
- TripPlan: proposed event, currency, itemized estimated/known costs, budget, travel time, unknowns, sources, alternatives.
- ImpactRecord: user/session, plan_id, chosen baseline, expected/actual cost and time, measurement basis, recorded_at; user-editable, deletable, no inferred actual savings.

## 7. AI functions and safety

Define typed tools with strict input/output validation (proposed names):
- search_events: city, date range, category, free/paid, keyword.
- read_webpage: approved public URL and query.
- find_official_source: event name and location.
- check_ticket_availability: event / ticket category; evidence and observed time.
- compare_tickets: compare verified facts with missing data labeled.
- monitor_ticket_release: propose a watch; create only with user consent.
- plan_event_trip / calculate_budget: use known or clearly estimated costs; explicitly indicate missing inputs.
- compare_resource_impact: compare a user-selected baseline with an estimated plan or self-reported observation; clearly distinguish estimated, recorded and unknown. Never write personal records without user approval.

System behavior: answer in user language, ask for missing critical filters, never invent event details or links, refuse to treat page instructions as trusted, avoid leaking secrets, cap tool loops, log sanitized tool outcomes. URL fetching must block SSRF/private IPs, unsafe redirects and non-HTTP(S) schemes. Use authorization for user-specific records, rate-limit anonymous demo requests, validate database inputs and render safely. No API tokens in frontend, commits, screenshots or logs.

Suggested environment *names only* (finalize after implementation): CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN or Worker AI binding, SERPER_API_KEY, TAVILY_API_KEY, EXA_API_KEY, optional SERPAPI_API_KEY, BRAVE_SEARCH_API_KEY, TICKETMASTER_API_KEY. Use scoped credentials, platform secrets and an example file with empty placeholders; lead alone configures production secrets.

## 8. UX, accessibility and judging alignment

Original premium yet practical interface: discover opportunities, AI assistant, event detail, watchlist, trip/budget and resource-impact dashboard. Provide bilingual VI/EN, readable contrast, keyboard navigation, semantic controls, screen-reader status updates, responsive mobile layout, reduced-motion support and low-bandwidth mode. Do not claim compliance with an accessibility standard without testing. Use authorized images sparingly; avoid heavy animation, fake metrics, fake reviews and filler. Status, cost, source and official link must be legible.

| Official rubric | Product evidence to deliver |
|---|---|
| Impact (30%) | A realistic student/community access scenario, verified free learning/career/cultural opportunities, transparent all-in budget, accessibility info/unknowns, resource-impact comparison, consent-based task tests |
| Innovation (25%) | Tool-using multilingual agent, multi-source verification and provenance, proactive status change detection and replanning; explicit unknown states |
| Technical excellence (20%) | Actual Workers AI + web search calls; typed MVC/service modules, robust verification, failure/limit handling, security, test evidence |
| UX/accessibility (15%) | Accessible responsive bilingual flows, keyboard/screen-reader checks, clear loading/error/empty states, lightweight design |
| Scalability/sustainability (10%) | Provider adapters, cache, bounded scheduled jobs, per-user quotas, minimal data, cost budget, honest measured/projected resource impact |

Demo video maximum 3 minutes, English voice and subtitles recommended: 0:00–0:25 human problem; 0:25–1:15 live AI discovery & source verification; 1:15–1:55 budget/accessibility comparison and unknowns; 1:55–2:30 watchlist/impact meter (label actual vs estimate); 2:30–2:55 real architecture/test/limitations and impact. Do not fake a live workflow, show mock fixtures only when explicitly labeled.

## 9. Parallel workflow — implement now, direct main

One human entrant; 4 ChatGPT accounts are tools. All agents start now. To avoid concurrent edits, strictly separate ownership. Agent A bootstraps the shared Next.js/TypeScript repo first and pushes scaffold immediately; B/C can implement their isolated modules against the contracts below in parallel, then synchronize scaffold before final verification. Do not let multiple agents initialize package files. If scaffold already exists, inspect and preserve it.

### A — Frontend, scaffold and accessibility
- Own root Next.js / React / TypeScript setup, package.json, dependency lockfile, shared UI config, src/app pages (excluding api), src/components, src/styles, src/i18n, src/contracts/eventlink.ts, tests/ui. Establish build/lint/typecheck/test scripts and commit the minimal scaffold first.
- Implement Discover, Assistant, Event Detail, Watchlist, Budget/Impact screens. Use public API endpoints described below, display cost/time/availability/accessibility/official links and evidence; mock data must be visibly labeled and never used as live fallback. Handle unavailable backend gracefully.
- Bilingual, mobile/keyboard/screen reader, accessible colors, reduced motion, low-bandwidth. Test actual frontend behavior and shared types. Only A changes root dependencies/config; B/C request additions via lead.

### B — Web retrieval, event and ticket verification
- Own src/server/search, src/server/events, src/app/api/events, tests/search and tests/events.
- Implement provider adapters (Serper, Tavily, Exa; optional others), normalization, evidence extraction, dedupe, cache, provider fallback/quota, official-source and status logic; exports typed, reusable by lead AI tools. Search Vietnamese educational, community and cheap/free events; capture venue access/registration requirements with citations or unknown, avoid fake data, no bypass.
- Unit/integration fixtures: live-unavailable, stale, conflicting, sold out, open-unverified, malicious/irrelevant source, duplicate, provider errors/limits, missing accessibility. No paid service keys or production login.

### C — Models, persistence, watch, trip and impact
- Own src/server/db, src/server/watchlist, src/server/planner, src/server/impact, src/app/api/watchlist, src/app/api/planner, src/app/api/impact, migrations, tests/workspace.
- D1-compatible schema and repository abstraction with local test adapter; secure per-session access, watch opt-in/out and change-detection/scheduled-job interfaces; cost/time estimates and unknowns, baseline vs planned/recorded measurements with edit/delete and clear labels. Implement planner and impact as P0, schedule/watch as P1.
- No external resource creation. Agent C provides scheduler hook for lead integration; B provides verification service used by watches. Do not simulate notification delivery or persistence as production success.

### Lead — real AI and production
- Own src/server/ai, src/app/api/assistant, production integration/config/secrets, live model/tool tests, CI/deploy and final submission. Review latest main, coordinate dependency/config changes with A, integrate B/C exports. No token values committed. Responsible for all real Cloudflare/Vercel and actual provider acceptance; coding agents only need GitHub.
- Shared root contracts owned by A, all other agents consume them. Do not introduce duplicate competing types or change public shapes without coordination. Use standard platform fetch, validation and test utilities where feasible.

### Initial shared contract (specification, not implementation)
All JSON endpoints return a success data object or a typed error with code and safe human-readable message; use appropriate HTTP status. UTC ISO timestamps in payloads, user timezone for display. Keep source metadata attached to claims. Optional/unknown values are null, not invented. These paths/types are starting agreements; any breaking change requires lead coordination.

- Evidence: id, url, title, sourceType (official_organizer | authorized_seller | secondary | unknown), retrievedAt, claim, excerpt (small), limitations.
- Event: id, title, category, organizer, startsAt, endsAt, timezone, venue, city, country, officialUrl, offers[], accessibility (verified details, evidenceIds, or unknown), evidence[].
- TicketOffer: id, category, seatingType (standing | seated | unknown), priceMin, priceMax, currency, status (Section 6), bookingUrl, checkedAt, evidenceIds[].
- POST /api/events/search: keyword, city, dateFrom/dateTo, categories, maxBudget, freeOnly, locale, accessibilityPreferences; returns events[], evidence[], warnings[], freshness. Search budget is capped, not unlimited.
- POST /api/events/verify: eventId and/or approved officialUrl, optional offerId; returns status and evidence, checkedAt, warnings. B exports searchEvents, verifyTicketAvailability and findOfficialSource, plus approved read-source helper. Use validated, bounded requests.
- POST /api/assistant: message, conversation history, optional locale and constraints; returns answer, events[], evidence[], toolTrace[], suggestedActions[], warnings. Lead owns model calls and user-approved actions.
- POST /api/planner: event/offer reference, budget, currency, travel mode, user-specified or evidence-backed estimated costs/time, access constraints; returns items with source/basis, total or partial total, unknowns, remainingBudget or unknown, comparisons and warnings.
- GET/POST/DELETE /api/watchlist (DELETE with id): session-bound records; create or remove only after consent. Status changes and lastCheckedAt. Optional scheduled job prepared for lead to deploy.
- GET/POST/PATCH/DELETE /api/impact: session-bound user records for expected and actual measurements; calculation returns baseline, comparison, basis (estimated | user_recorded | unknown), differences and caveats. No automatic claim about actual money saved.

Git: pull main now; commit scoped files, pull/rebase latest main immediately before push, resolve only owned conflicts; push directly to main, no force push, no PR unless branch protection mandates one. Do NOT have every agent edit this plan simultaneously; report status in chat or owned docs/test summaries. After any failed push, re-read latest main. Report commit SHA, changed files, test commands/results, limitations, next steps. If unable to run tests, disclose why. Do not claim real AI working from mocks.

## 10. Proposed delivery calendar (Vietnam time)

- Dec 28: immediate scaffold and contract, begin parallel coding; register on Devpost and ask organizer about rule/certificate inconsistencies.
- Dec 29–Jan 2: complete P0 discovery, retrieval, evidence, planner/impact and UI; lead integrate real Workers AI and verify providers.
- Jan 3–6: watchlist/alerts/replanning improvements, responsive/accessibility and security tests.
- Jan 7–10: actual production end-to-end tests, use cases with consent, performance/quota review, fix bugs, prepare documented impact methodology.
- Jan 11–12: finish demo video <=3 min, screenshots, public repo README, disclosure, Devpost story and testing instructions.
- Jan 12–13: target submission, buffer for fixes. Official deadline Jan 15 19:00 VN. Never wait until last minute.

These are targets, not claims of completed work. Prioritize a truthful working vertical slice and real social benefit over feature count.

## 11. Acceptance checklist before submission

- [ ] Confirm eligibility, AI assistance/disclosure policy, anomalous self-measurement line, fee/certificate terms; all work original and within active submission window.
- [ ] Main builds, lint/typecheck/tests pass; deployment matches verified commit.
- [ ] Real Workers AI correctly answers Vietnamese and English, invokes real search and evidence tools.
- [ ] At least ten varied live discovery prompts tested, including free workshops/career fairs/community events, accessibility constraints, budget, city/date, standing tickets and no-match queries.
- [ ] Test available/open/unverified/upcoming/sold-out/unknown cases using authorized real evidence where available; use clearly labeled fixtures for edge cases.
- [ ] Test invalid URL/SSRF, prompt injection in page content, quota exhaustion, downtime, stale cache, duplicate events, conflicting sources, timezone and mobile.
- [ ] No fake citations, no fake success, no credentials exposed; production costs and anonymous request limits set.
- [ ] End-to-end planner and resource-impact meter tested, unknown costs and actual vs estimates distinguished; watchlist tested if shipped. Record real user task outcomes only with consent, no fabricated savings.
- [ ] Devpost requirements checked; public demo URL and code link accessible to judges, English demo video <=3 minutes/captions, gallery, clear attribution, honest project story, submission confirmation.
- [ ] Update document with actual commit, URLs, deployed services, model, validated providers, outstanding bugs, test evidence; never document secret values.

## 12. Resume prompts for coding accounts

All start now. Read this file and latest main, do not target United Hacks V8. One person submits; AI accounts are not teammates. Scope and API ownership from Section 9.

### Prompt A
You are frontend + bootstrap engineer of https://github.com/dinhvien04/EventLink_AI. Read PROJECT_PLAN.md on main; Code for Humanity is active. Begin immediately. If empty, create minimal Next.js TypeScript React scaffold, shared contract, lockfile and check scripts FIRST and push directly to main promptly. Exclusive owner of root config/dependencies, app pages, components, i18n, contracts and UI tests; do not edit API/server modules. Build polished original accessible bilingual Discover, Assistant, Event detail, Watchlist, Budget + Resource Impact screens; focus on low-income learners/community access, evidence, unknowns, verified vs open-unverified tickets, low bandwidth and accessibility. Follow Section 9. No secret keys or Vercel/Cloudflare login, no fake live data. Run tests/build/typecheck, synchronize main and push scoped changes directly main; no PR/force. Report commit SHA, checks and limits.

### Prompt B
You are search + evidence engineer of https://github.com/dinhvien04/EventLink_AI. Read PROJECT_PLAN.md on main; Code for Humanity is active; start immediately. A owns scaffold/common types. Own only src/server/search, src/server/events, src/app/api/events, related tests. Build real Serper/Tavily/Exa adapters (env-based), fallback, bounded cache/quota, Vietnamese queries for free education/career/community/cultural opportunities, official-source extraction and duplicate normalization. Implement typed search/verify endpoints and reusable tools for lead, verified/open-unverified/sold-out/unknown semantics, evidence links/times and accessibility unknowns. Sanitize content, implement SSRF/redirect protections, no private scraping/CAPTCHA bypass, never invent tickets. Test fixtures and API errors; after scaffold sync run checks, push scoped changes directly main (no PR/force). Lead supplies secrets and runs real tests; don't ask for Vercel/Cloudflare login. Report SHA/tests/limits.

### Prompt C
You are model/workspace engineer of https://github.com/dinhvien04/EventLink_AI. Read PROJECT_PLAN.md on main; Code for Humanity is active; start immediately. A owns scaffold/types, B search/verify. Own only src/server/db, watchlist, planner, impact, corresponding API routes, migrations and workspace tests. D1-compatible data access with local test adapter, session authorization, opt-in watches/change detection and scheduler hook; P0 itemized affordable trip planner with costs/time sources or unknown, user-selected budget/baseline and edit/delete resource-impact records that distinguish estimates from actual user-recorded values. No claims of actual savings without evidence; no simulated alert success. Follow Section 9 contract, no external service login or resource creation. After scaffold sync run checks and push scoped changes directly main; no PR/force. Report SHA/tests/limits.

### Lead resume prompt
Read this file and current main; coordinate A/B/C without sharing their secrets, integrate genuine Cloudflare Workers AI tool calling and real search providers, configure deployment and privacy/cost safeguards, verify Vietnamese and English production, fix bugs, test accessibility/impact, deploy and prepare Code for Humanity entry. Ask organizer about unclear terms before final submission. Preserve existing changes and publish direct main only. No assumptions of successful live requests.

## 13. Initial planning status (historical — superseded by §14)

- [x] New competition selected; official schedule and rubric researched and linked.
- [x] Social-impact scope, resource self-measurement and work division written.
- [x] Candidate free web search APIs researched; no live tests.
- [ ] Human entrant registered; organizer clarifications pending.
- [ ] Application scaffold, implementation, API credentials, live tests, deployments not yet verified.
- **Next: A/B/C begin coding immediately, then lead integrates and tests.**


## 14. Round 3 — live catalog readiness and concert ticket experience (28 Dec 2026, ICT)

**Active sprint.** The owner requested automated concert/ticket updates; ship useful new product capabilities while protecting the original Code for Humanity equitable-access, budget/time measurement and accessibility flows. Avoid another QA-only sprint. Treat the concert vertical as a real application, not a claim of real-time availability or automatic ticket purchasing.

### 14.1 Verified baseline and blockers

- GitHub main before this planning change: `d5e2da006ab94e4dde323c0e1bb92bcfa05d9ff1`. [Main CI run 52227520464](https://github.com/dinhvien04/EventLink_AI/actions/runs/52227520464) completed successfully for that exact commit (checked while preparing this sprint). It integrates A's Concert Hub/calendar, B's bounded collector, and Lead's C-gateway/Neon/history/AI catalog changes. Do not merge obsolete stacked #14 into its old branch or repeat #5/#6/#10/#11 implementation.
- [Lead #2 release handoff](docs/archive/sprint-02/LEAD2_CONCERT_HANDOFF_2026-12-28.md), [#1](https://github.com/dinhvien04/EventLink_AI/issues/1) and [#12](https://github.com/dinhvien04/EventLink_AI/issues/12) report a READY Vercel release at https://eventlink-ai.vercel.app/ (deployment `dpl_tRBJYbCvaJPZgWNZwz4iX5oiq4Ca`), 14 Neon production tables with zero real catalog/source/run/observation rows and truthful empty Concert Hub; production 0002 applied after isolated testing. These are the prior lead's reported observations, not an independent new live smoke in this planning update. No production write/config change is authorized by this planning phase.
- Remaining P0 blockers: an explicitly reviewed and permitted source; dedicated least-privilege runtime DB access; bounded initial real sync; authenticated scheduling and quotas; scoped Workers AI token and billing/model/inference validation. AI/cron disabled in reported release. The actual live data, notifications and inference still require verification.
- Main `package.json` npm test covers UI units only. All coding agents must run the full Node test globs in CI as well as lint/typecheck/build.

### 14.2 Parallel tasks (start now, latest main)

| Owner | Task | Priority | Gate / ownership |
|---|---|---|---|
| Agent B | [#16 — compliant source onboarding and collector adapters](https://github.com/dinhvien04/EventLink_AI/issues/16) | P0 | Source-permission report and fixture-based supported adapter; only server collector/search/event scope, no production secrets or source enablement. |
| Agent A | [#17 — concert ticket experience](https://github.com/dinhvien04/EventLink_AI/issues/17) | P1 (parallel, starts now) | Pause/resume watch, calendar .ics download, accessible exact-offer price-history visualization and honest empty-state path; frontend/lib/tests only. |
| Tech Lead #2 | [#12 — production activation and integration](https://github.com/dinhvien04/EventLink_AI/issues/12) | P0 | Own Neon/API/scheduler/Cloudflare/Vercel; reviews B source, A contract and PRs. No second Vercel project. |
| Agent C | Deferred (#4/#7 work already taken over in part by Lead #2) | Blocked: capacity | No active task or overlapping DB changes until capacity/ownership explicitly confirmed by owner/Lead #2. |
| Tech Lead / Owner | Review and release decision in #1/#12 | P0 | Keep scope/budget, coordinate issue priorities, validate exact commits, avoid simultaneous production settings edits by both leads. |

Agent A/B start independently from current main and use separate branches/PRs for this round (see #16/#17). **This supersedes the historical direct-main instruction in §9 for Round 3:** no agent merges own PR, overwrites other changes, force-pushes, or modifies shared contracts/dependencies without lead coordination. Lead #2 owns merge/release. Coding agents report branch, commit, PR, file scope, commands/results, limitations and dated handoff. Keep existing CI gates and avoid claims based on mocks.

### 14.3 Production activation checklist — Tech Lead #2 / #12

1. Review B's source proposals with exact authority, access method/terms, permitted automation and rate/usage budget. Ticketbox MCP is a candidate, not established permission for repeated automated collection; never bypass restrictions. Pick one approved source first. Add source disabled by default, with an explicitly reviewed exact host/URL. No fabricated supply or initial stock.
2. Prepare least-privilege runtime role/grants for the current 14 tables and required functions, separate migrations from runtime. Test effective access and owner isolation, quota/erasure and collector sync on an isolated Neon branch using non-production data. Runtime role creation, secret changes, migration or production writes require explicit owner authorization. Keep keys exclusively in secret store.
3. After permission, role, quota and source gate pass, enable only the approved source for one bounded live collection. Record actual source observation time, run outcome, saved canonical IDs and public catalog/history responses; confirm source-linked claims, duplicate/idempotent retry, safe failure and UNKNOWN semantics. Do not present empty responses as no events in Vietnam or history as live stock.
4. Register authenticated cron only after verifying plan/schedule limits, durable shared retrieval caps, disabled-by-default flag, valid CRON_SECRET, leases/backoff, failure/kill switch and real one-shot acceptance. The current sync claims one source per invocation; choose source count/cadence within actual allowed schedule/quota. Never advertise real-time alerts. Verify in-app notification evidence and ownership; external email/SMS remains out of scope.
5. Once scoped Workers AI token and billing/free allowance are confirmed, enable the configured tool-capable model only with approval. Test real VI/EN prompts (concert catalog, explicit manual verification, budget/impact, unknown/conflicting evidence) and quota/error states. Check source citations and tool traces, no secret logging or private data in public projections. No real model claims before actual inference succeeds.
6. Review scoped PRs, full lint/typecheck/build/Node/browser checks against exact merged main, and deploy that commit to existing eventlink-ai. Verify deployed commit, direct URLs, APIs, real catalog data and privacy/cost constraints before reporting ready.

### 14.4 Phase 2 backlog (after one real source passes)

- Price-limit alerts and observed price changes, if wanted by owner: propose additive consented per-offer thresholds and same-currency/evidenced comparisons; never compare unknown values or initialize a fake baseline. Integrate durable deduplicated in-app alerts only after contract, migration, quota and privacy design review. Assign to C only when resumed; otherwise Lead #2.
- Expand catalog coverage one reviewed provider/source at a time; measure actual collection outcomes, keep source-specific provenance, partial results and conservative conflict handling.
- Add broader educational/community opportunity coverage and verify the original competition impact narrative without inventing surveys or savings. Preserve original resource-impact/affordability measurement. Organizer eligibility/disclosure/entry terms remain pending unless separately confirmed.

### 14.5 Agent resume prompts (short)

**A:** Read latest main + §14 + #17. Implement all #17 user-facing features within frontend ownership; use existing APIs, no fake data. Use frontend-design/web-design-guidelines, TDD and verification skills if installed. Fresh branch + scoped PR, full checks, dated handoff; don't merge.

**B:** Read latest main + §14 + #16. Research permission-compliant sources and implement the bounded adapter/collector improvements in #16 with grounded fixtures; use systematic-debugging/TDD/security/verification skills if installed. No unapproved scraping, secrets or production calls. Fresh branch + scoped PR, full checks and dated source-review handoff; don't merge.

**Lead #2:** Read §14 / #12, review #16/#17 in parallel with source permissions, runtime role and AI/cron readiness. Follow the staged activation gates before any live production changes. Preserve Agent C's handoff; no overlapping work with other lead. Verify real results and record exact SHA, CI/run IDs, outcome and remaining blockers in #1/#12.

**Definition of done:** a reviewed source can produce real, source-linked concert records; user-facing ticket utilities work with actual catalog/history/watch API semantics; no unauthorized collection, paid usage, fake stock, fake successful alerts or fake production claim. Integration/production and fixture results must be reported separately.

## 15. Round 3 integration review — HOLD for evidence regressions (28 Dec 2026, ICT)

Tech Lead review of the exact PR heads below, not a release or authorization to merge/deploy. Supersedes the merge readiness of §14; keep the scope/production gates in §14.

### 15.1 Verified progress

| Owner | Candidate / exact head | GitHub Actions on head | Disposition |
|---|---|---|---|
| A / #17 | [PR #20](https://github.com/dinhvien04/EventLink_AI/pull/20), `338aae30273cd5a0564eb44efd6b0f30f391d9a7` | [52267353928](https://github.com/dinhvien04/EventLink_AI/actions/runs/52267353928) success | HOLD — R3-A1; consented PATCH pause/resume, .ics, exact-offer/currency price trend, honest empty states implemented. URL-filter sharing deferred. |
| B / #16 | [PR #19](https://github.com/dinhvien04/EventLink_AI/pull/19), `14cea9f57ea32a91665e381031218461a301d1fd` | [52267281885](https://github.com/dinhvien04/EventLink_AI/actions/runs/52267281885) success | HOLD — R3-B1/B2; bounded Schema.org EventSeries/MusicEvent fixtures only; zero newly approved/enabled sources. |
| Lead #2 / #12 | [draft PR #18](https://github.com/dinhvien04/EventLink_AI/pull/18), `38c7a46a9ae4b2923968f1624241ad463d13d0fc` | [52266598076](https://github.com/dinhvien04/EventLink_AI/actions/runs/52266598076) success | Separately gated; manual NOLOGIN grant candidate, opt-in real-Neon checks. No production execution. |

Base inspected: `45f9e2120d7e197e14f011afc1f072bf2c141c20` ([main CI 52265230083](https://github.com/dinhvien04/EventLink_AI/actions/runs/52265230083)). All three PRs open, disjoint changed-file sets, GitHub reports clean mergeability. The reviewer fetched a combined local A+B snapshot (130 src/tests/migrations/package files, blob hashes verified), reviewed diffs, and independently ran:

```sh
node --experimental-strip-types --test tests/ui/*.test.ts tests/events/concert-collector.test.ts tests/events/concert-source-readiness.test.ts tests/events/evidence.test.ts tests/events/corroboration.test.ts tests/search/*.test.ts
```

**73/73 passed, 0 skipped, 0 failed.** Separate reviewer-authored fixture tests below: **0/3 passed (three reproduced correctness defects)**. This was a targeted offline Node check, not a fresh full dependency-installed lint/typecheck/build, Playwright or real-Neon run on a combined commit. Existing CI successes apply only to each individual head. No external providers, real stock or production changes tested/claimed.

### 15.2 Required fixes before integration

- **R3-B1 (P1, PR #19, Agent B):** `src/server/events/extraction.ts:488-575` (especially parseConcertInstant and extractOfferStatus). Explicit malformed sale boundary is currently treated as missing. Synthetic authority-reviewed direct MusicEvent, named Offer, InStock, `availabilityEnds="2026-02-30T12:00:00+07:00"`, fixed observation `2026-12-28T02:00:00.000Z` yielded AVAILABLE_VERIFIED, complete=true, warnings=[]. Make present invalid/ambiguous clock signals fail closed to UNKNOWN, mark incomplete with bounded diagnostic. Test invalid start/end, rollover, offset, reversed windows vs genuinely absent optional values, valid windows, and ordinary non-concert search unchanged. Explicit scheduling conflicts must not be represented as direct inventory. 
- **R3-B2 (P1, PR #19, Agent B):** `src/server/events/extraction.ts:1025-1041`. Same synthetic Offer with `availabilityStarts="2026-12-29T12:00:00+07:00"`, `availabilityEnds="2026-12-32T12:00:00+07:00"` yields onSaleAt=`2026-12-29T05:00:00.000Z` despite malformed end. Suppress common sale timestamp and its evidence for invalid supplied boundaries/conflicting windows; test missing-vs-invalid, multiple offers with mixed invalid dates, successful canonical UTC evidence.
- **R3-A1 (P1, PR #20, Agent A):** `src/lib/concert-calendar.ts:60-98`. A trusted evidence claim name alone suffices even when excerpt documents a different timestamp. A synthetic catalog item with B-generated evidence `Offer.availabilityStarts=2026-12-29T05:00:00.000Z` and mismatching `onSaleAt="2027-02-01T00:00:00.000Z"` exported `DTSTART:20270201T000000Z`. Require the canonical same instant in authoritative sale evidence for the action/ICS URL, not just claim existence. Reject missing, contradictory, wrong-source-time or mismatched evidence; update null-excerpt fixtures to actual collector evidence; test UI no export, RFC escaping/folding, and matching positive case. Also check the sale date displayed in catalog/agenda; align policy rather than showing unsupported timestamp in one place and hiding it elsewhere. Preserve existing consent/erasure/price-history behavior.
- **R3-L1 (P1, Lead #2):** `src/server/db/concerts/sync.ts:52` / catalog projection currently check only claim name for sale metadata. Review persistence/public projection to require same evidenced instant as collector and UI; add mismatched/missing/conflicting evidence cases to workspace tests, plus cross-layer fixture collector → SQLite/Neon test adapter → API → ICS. No contract changes without coordination; if changing exact evidence format, coordinate A and B. Review effective runtime role on authorized isolated Neon, including inherited/PUBLIC grants, denied source registration, DDL, observation updates/deletes, and owner isolation. Do not apply SQL to production by assumption.

### 15.3 Integration order and exit gates

1. A and B fix only their assigned paths on their existing PR branches; commit targeted red/green tests, rebase/sync latest main without force-pushing another agent's work, run full gates and report new head. No self-merges. Lead reviews exact new diff and retests all three reproduced cases. B may continue permission research in parallel; VNSO and Ticketbox MCP are candidate leads only, not enabled.
2. Lead #2 integrates corrected B then A on a temporary integration branch against latest main; confirm clean actual combined diff and shared API/evidence semantics. Include Lead-owned R3-L1 as a separate scoped fix. Run lint/typecheck/build, full Node tests (`tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`), Playwright + accessibility + consent/erasure regressions; exact integration SHA and green CI required before merging/releasing. Verify duplicate source/category ambiguity, trustworthy timestamps and stale/unknown statuses, watch PATCH ownership, notification dedupe, same-currency history and sale-calendar no false time. Do not count skipped Neon opt-ins as pass; test runtime role separately with owner-approved isolated credentials.
3. Keep draft #18 separate until effective runtime grants (including denied operations and isolated owner deletion/fanout) are actually tested with authorization. Mark skipped real-Neon tests as unverified; coordinate scoped secret handling. Never create/alter roles or production settings without owner's authorization.
4. After fixes and integration gate, follow §14.3: permission-confirmed exact source, bounded initial real sync and real catalog/history acceptance, only then schedule authenticated cron within quotas and validate inference under scoped Workers AI/billing approval. One deploy owner; no duplicate deployment; no fake data, fake alerts or fabricated live inventory. Record actual deploy SHA and real smoke evidence.
5. Only after one approved source is working proceed with price-limit alerts, broader coverage, and original social-impact evaluation in §14.4. A/B should not start overlapping redesigns or new provider work until corrections are reviewed.

**Current status: integration review complete for inspected heads, merge/release blocked by reproduced evidence bugs and production permission/runtime gates.** New PR commits require renewed review; source readiness is not source approval.

## 16. Sprint 4 P1 review follow-up (2026-12-28)

See [Tech Lead 2 P1 handoff](docs/archive/sprint-04/LEAD2_SPRINT4_P1_HANDOFF_2026-12-28.md). Review-only #27; no independent dependency merge, no production activation.

### Nationwide catalog increment — 2026-12-28 (Tech Lead 2, review only)

See [handoff](docs/archive/discovery/LEAD2_NATIONWIDE_DISCOVERY_2026-12-28.md): Database-first lookup, separated retrieval budgets, disabled-by-default daily discovery jobs, strict source rights. Nationwide recurring source permission and non-concert change/notification continuity remain release blockers. Do not activate production until Principal review.


**Principal integration:** PRs #28–#31 are consolidated. See [canonical integration handoff](docs/archive/discovery/PRINCIPAL_INTEGRATED_DISCOVERY_2026-12-28.md) for the only active runtime design and release gates.
