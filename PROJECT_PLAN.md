# EventLink AI — Project Plan & Handoff

> Planning document only — updated 2026-12-28 (Asia/Ho_Chi_Minh).
> Repository: https://github.com/dinhvien04/EventLink_AI
> Competition target: United Hacks V8.
> Status: PRE-HACKATHON / RESEARCH ONLY. No implementation, deployment, API tests, or production features are claimed.

## 1. Competition and working rules

- This is a new project, separate from UniAgent-AI. Do not reuse application code or assets submitted to another hackathon.
- The earlier research notes indicated a roughly 41-hour competition window, 09 Jan 2027 07:00 to 11 Jan 2027 00:00 Vietnam time. Treat these dates as provisional until confirmed on the official Devpost schedule and rules.
- Recheck official rules for eligible pre-event planning, AI assistance, originality, solo participation, submission requirements, judging tracks, and certificates. Do not begin implementation until the official coding window opens. If this planning document is not permitted in the submission repo, keep it separate from the competition deliverables.
- The human participant is one person. AI tools assist with code; do not claim AI accounts are human teammates.
- Budget target: USD 0 within actual free-tier limits. No paid plan or automatic spending without explicit owner approval.
- GitHub is the source of truth. After coding starts, read the newest main and this file before each task. Do not assume chat memories or connected account permissions transfer across accounts.

## 2. Product concept

**EventLink AI — Find real events. Verify tickets. Plan your trip.**

An AI-powered event discovery and attendance planner that answers natural-language questions using current web sources rather than a static event catalog.

Example: “Tìm concert miễn phí ở Hà Nội cuối tuần này, ưu tiên vé đứng, còn đăng ký được, ngân sách 200k.”

Problem: event announcements, registration links, ticket releases, venue rules, transport and prices are scattered across organizer pages and ticketing platforms. People miss release windows, confuse ticket categories, or travel unnecessarily.

Solution:
1. Discover relevant events from public web sources and supported event APIs.
2. Read organizer and ticket seller pages; extract date, location, official URL, price, ticket categories and status, with source and timestamp.
3. Recommend events based on city, date, budget, free/paid and seat/standing preferences.
4. Let the user save events and monitor public release/status changes within allowed rate limits.
5. Build an attendance plan and update it if a date, price or ticket status changes. Estimates are labeled and never presented as verified real-time transport fares.

Initial audience: students, concertgoers, esports fans, and people looking for affordable local cultural events, starting with Vietnam (especially Hanoi). International coverage is optional. Do not promise complete coverage of the internet or all social platforms.

## 3. Scope and priorities

| Priority | Deliverable | Acceptance criteria |
|---|---|---|
| P0 | Real web-powered AI chat | Cloudflare Workers AI calls actual search/read tools; Vietnamese and English; verifiable links and timestamps; honest errors |
| P0 | Discovery / event detail | Filter by city, date, price, category; deduplicated events; official link; source-aware status |
| P0 | Ticket verification | Explicit status semantics; never infer inventory from a search snippet or a visible purchase button |
| P0 | Polished responsive interface | Clear loading, empty, error, quota and stale-data states; keyboard accessible; readable source cards |
| P0 | Public production demo | Works without exposing personal accounts or secrets; tested actual AI; documented limitations |
| P1 | Watchlist and release alerts | User can opt in/out; scheduled checks; event changes captured; no aggressive polling |
| P1 | Budget and attendance planner | Show ticket + estimated travel costs; alternatives and constraints; cite live data if available |
| P1 | Agent action transparency | Show sources, tool steps, freshness and why the recommendation matches |
| P2 | International adapter, multilingual enhancements, calendar export | Implement only if P0/P1 are stable |

Non-goals: reselling tickets, automated bulk purchases, payment processing, bypassing CAPTCHA/login, scraping private posts, or pretending to have live inventory without permission.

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

Start with Serper + Tavily + Exa; activate optional providers only if useful. Benchmark Vietnamese relevance with real local queries once coding is permitted. Ticketmaster is optional and its Vietnam coverage is not assumed. Transaction/inventory access may require an approved partner API: https://developer.ticketmaster.com/products-and-docs/apis/partner/.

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
- Event: canonical ID, title, category, organizer, starts_at, ends_at, timezone, venue, city, country, official_url.
- TicketOffer: event_id, category, seating_type (standing/seated/unknown), price_min/max, currency, status, booking_url, checked_at, evidence_id.
- Evidence: source_url, source_type, relevant text excerpt or structured data, retrieved_at, claim, confidence/limitations.
- Watch: owner/session, event_id, preferences, alert conditions, next_check, enabled.
- Alert: watch_id, detected_change, timestamp, delivery status.

## 7. AI functions and safety

Define typed tools with strict input/output validation (proposed names):
- search_events: city, date range, category, free/paid, keyword.
- read_webpage: approved public URL and query.
- find_official_source: event name and location.
- check_ticket_availability: event / ticket category; evidence and observed time.
- compare_tickets: compare verified facts with missing data labeled.
- monitor_ticket_release: propose a watch; create only with user consent.
- plan_event_trip / calculate_budget: use known or clearly estimated costs.

System behavior: answer in user language, ask for missing critical filters, never invent event details or links, refuse to treat page instructions as trusted, avoid leaking secrets, cap tool loops, log sanitized tool outcomes. URL fetching must block SSRF/private IPs, unsafe redirects and non-HTTP(S) schemes. Use authorization for user-specific records, rate-limit anonymous demo requests, validate database inputs and render safely. No API tokens in frontend, commits, screenshots or logs.

Suggested environment *names only* (finalize after implementation): CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN or Worker AI binding, SERPER_API_KEY, TAVILY_API_KEY, EXA_API_KEY, optional SERPAPI_API_KEY, BRAVE_SEARCH_API_KEY, TICKETMASTER_API_KEY. Use scoped credentials, platform secrets and an example file with empty placeholders after competition opens.

## 8. UI and demo direction

Design an original premium event-discovery interface (not a copy of a proprietary product): immersive but fast event imagery only when licensed/authorized, typography, clear filters, a conversational AI assistant and evidence-linked event cards. Standing/seated/free labels, date and venue, source timestamp, status, and official call to action need to be legible. Avoid decorative clutter and fake reviews or invented events. Mobile and keyboard accessibility mandatory.

Pages: Discover, AI Assistant, Event detail, Watchlist, Trip/Budget planner; settings/help if required. Provide Vietnamese and English experience, English competition demo.

Suggested judge story: missed registration -> one language request -> live search -> source-backed ticket check -> watch for changes -> affordable attendance plan. The differentiator is trustworthy agentic verification and action, not the chatbot alone. Use real public sources and show limitations honestly.

## 9. Team workflow across four ChatGPT accounts (after official start)

Owner / lead account: access to GitHub, Cloudflare, Vercel and other approved APIs. Establish shared schemas and interfaces, integrate, manage secrets, verify live model + search providers, run production tests, deploy, update this handoff, package submission.

Coding account A — UI/UX:
- Own frontend pages/components/styles, responsive design, accessibility, bilingual experience.
- Use shared API contract; clearly label mock/test data and do not represent it as live.
- Test owned areas; no production credentials or Vercel/Cloudflare login required.

Coding account B — Search + ticket evidence:
- Own provider adapters, retrieval, normalization, source validation, ticket status, cache and tests.
- Test unit/fixture cases locally with no secret-dependent acceptance claims. Lead tests live providers.
- Do not implement restricted/bypassed access.

Coding account C — Workspace / watch / trip:
- Own persistence layer, watchlist, scheduled-check abstractions, notification preferences, budget planner, tests.
- Coordinate shared interfaces with account B and lead; do not create external resources or deploy.

Git workflow: user prefers main-only. Pull latest main before starting and immediately before pushing; coordinate non-overlapping files, never force push, do not overwrite concurrent work, run available checks, commit small scoped changes directly to main when permitted. If shared-file conflicts occur, communicate to lead rather than silently resolving away others' work. Keep a brief task status in the handoff when done. No PR unless lead explicitly requests one or branch protections require it. Do not claim progress that is not committed.

## 10. Suggested schedule (relative to official start)

- Hours 0–3: confirm rules, choose stack, scaffold repo, agree contracts, split work.
- Hours 3–14: implement P0 search/AI/evidence/UI in parallel through the separate coding accounts.
- Hours 14–24: integrate P0, test real providers; implement watchlist and planner if stable.
- Hours 24–32: mobile, accessibility, security, rate limits, bug fixes, production deployment.
- Hours 32–37: record English demo with captions, screenshots, README and Devpost story.
- Final hours: final end-to-end smoke, submit before deadline, preserve confirmation and links.

Schedule is a proposal, not a promise of completion. Prioritize a reliable vertical slice over feature count.

## 11. Acceptance checklist before submission

- [ ] Confirm eligibility and coding window, all work original and disclosures compliant.
- [ ] Main builds, lint/typecheck/tests pass; deployment matches verified commit.
- [ ] Real Workers AI correctly answers Vietnamese and English, invokes real search and evidence tools.
- [ ] At least ten varied live discovery prompts tested, including free concert, esports, city/date, standing tickets and no-match queries.
- [ ] Test available/open/unverified/upcoming/sold-out/unknown cases using authorized real evidence where available; use clearly labeled fixtures for edge cases.
- [ ] Test invalid URL/SSRF, prompt injection in page content, quota exhaustion, downtime, stale cache, duplicate events, conflicting sources, timezone and mobile.
- [ ] No fake citations, no fake success, no credentials exposed; production costs and anonymous request limits set.
- [ ] End-to-end watchlist/planner tested if shipped; state limitations accurately.
- [ ] Devpost requirements checked; public demo URL and code link accessible to judges, English video/captions, gallery, clear attribution, honest project story, submission confirmation.
- [ ] Update document with actual commit, URLs, deployed services, model, validated providers, outstanding bugs, test evidence; never document secret values.

## 12. Resume prompt for a new account

Read PROJECT_PLAN.md from dinhvien04/EventLink_AI on main and inspect the current repo. Follow the official competition rules; before the coding window, only plan. After the opening, implement only the task assigned by the lead account, use current shared interfaces, test locally, pull latest main and push scoped commits directly to main (no force push; no Vercel/Cloudflare credentials required for coding accounts). Report changed files, commit SHA, tests actually run, limitations, and remaining work. The lead account handles secrets, actual API/AI production verification, integration and deployment. Do not claim any feature works until it has been tested.

## 13. Current handoff status

- [x] Concept and architecture researched.
- [x] Candidate free web APIs identified; no live provider test performed.
- [ ] Official rules and precise timeline re-confirmed before implementation.
- [ ] Code, credentials, tests and deployment: intentionally not started.
- Next step: wait for official coding start and lead assigns tasks.
