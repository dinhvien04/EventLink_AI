# EventLink AI — Frontend & UI/UX Plan (archived proposal)

> **Superseded on 2026-12-28:** Code for Humanity is the active competition. See [PROJECT_PLAN.md](../../PROJECT_PLAN.md), [API_CONTRACT.md](../architecture/API_CONTRACT.md), and [FRONTEND_HANDOFF.md](../archive/sprint-01/FRONTEND_HANDOFF.md). The original United Hacks V8 planning constraints below no longer govern the active build.

> **Status:** PRE-HACKATHON / PLANNING ONLY  
> Updated: 2026-12-28 (Asia/Ho_Chi_Minh)  
> Owner: Coding Account A (UI/UX), assisting the human participant  
> Parent handoff: [PROJECT_PLAN.md](../../PROJECT_PLAN.md)

This document is a planning artifact, not implementation, a design asset, a tested feature, or a deployment. Do not write application code, generate implementation assets, install project dependencies, test APIs, or deploy before the official coding window opens. Reconfirm eligibility, AI assistance, originality and pre-event planning rules before implementation; keep planning-only files outside the competition deliverables if the organizer requires it.

## 1. Goal and timeline

Build an original, polished, accessible, bilingual event-discovery experience that makes source-backed ticket verification and attendance planning useful to real users. Prioritize a reliable vertical slice over feature count.

United Hacks V8's published schedule (subject to official changes):

| Milestone | EST | Vietnam time (UTC+7) |
|---|---|---|
| Opening ceremony | 2027-01-08 19:00 | 2027-01-09 07:00 |
| Submission deadline | 2027-01-10 12:00 | 2027-01-11 00:00 |

The planned development window is 41 hours. Reconfirm the actual coding start with organizers before writing code.

Official references:
- https://unitedhacksv8.devpost.com/
- https://unitedhacksv8.devpost.com/rules
- https://unitedhacks.hackunited.org/

## 2. Product experience

**EventLink AI — Find real events. Verify tickets. Plan your trip.**

Primary audience: students, concertgoers, esports fans and local cultural-event attendees in Vietnam, initially focused on Hanoi. Build for Vietnamese and English; provide an English demo for judges.

Core user journeys:
1. Discover events with natural-language search or structured filters.
2. Compare relevant event cards, including venue, date, price and ticket status.
3. Open an event's detail view and inspect the evidence behind its claims.
4. Ask the AI Assistant to refine recommendations or clarify ticket details.
5. Save an event to a Watchlist with explicit monitoring consent, if supported.
6. Build an attendance plan with clearly identified estimated expenses.

No fake inventory, events, citations, reviews, monitoring success or real-time fare claims.

## 3. Visual direction (proposal)

Premium Event Discovery: immersive, editorial event imagery paired with a clean, evidence-focused AI interface; original dark-first design with understated accents and generous spacing. Use only licensed or authorized event images; reserve a neutral fallback for missing images. Do not imply generic stock imagery depicts a specific real event.

| Design token | Candidate |
|---|---|
| Background | `#0B1020` |
| Surface | `#151D30` |
| Primary | `#8B5CF6` |
| Accent | `#22D3EE` |
| Primary text | `#F8FAFC` |

- Typography: assess Be Vietnam Pro or Inter for legible Vietnamese diacritics and consistent English headings.
- Use an accessible spacing/type scale, consistent card radius and a restrained icon family.
- Use light animation and honor reduced-motion preference.
- Ensure contrast; status labels carry text and not color alone.
- Mobile-first. Consider optional light mode after P0 is stable.
- Keep source links, freshness and official calls to action readable; no decorative clutter.
- Do not create visual assets, wireframes or code before the official start.

## 4. Information architecture and priorities

| Page | Proposed route | Priority | Outcome |
|---|---|---|---|
| Discover | `/` | P0 | Search and filter real events |
| Event Detail | `/events/[id]` | P0 | Verify event and ticket facts |
| AI Assistant | `/assistant` | P0 | Sourced conversational discovery |
| Watchlist | `/watchlist` | P1 | Save and monitor events with consent |
| Trip Planner | `/planner` | P1 | Build an affordable attendance plan |
| Settings | `/settings` | P2 | Language and optional preferences |

Desktop: persistent navigation to primary sections with a clear language switch. Mobile: compact navigation that does not hide key actions, accessible filter sheet, and single-column cards. Validate actual navigation after the shared scaffold is available.

### 4.1 Discover (P0)

- Natural-language search entry and structured keyword/filter form: city, date range, price/free-paid, category and seating preference when supported.
- Clear active filters, reset action, result count only if supplied accurately, and pagination/load-more only if supported.
- Responsive event cards: title, category, image/fallback, localized date/time, city/venue, price range/currency or explicitly unknown, standing/seated labels when known, ticket status, freshness and detail link.
- Save/watch action only using the approved API and correct authentication/consent behavior.
- Empty result state should help adjust filters without inventing results.
- AI Assistant handoff should preserve relevant search intent where possible.

### 4.2 Event Detail (P0)

- Prominent event title, image/fallback, schedule, venue, organizer, category and official link.
- Ticket offers grouped by category: price, currency, seating type, status and observation timestamp.
- Evidence panel ties each consequential claim to its source URL, source type, retrieval time and known limitations.
- Distinguish an official sales/registration link from verified availability; present conflicts, stale facts and unknown fields honestly.
- Official booking link is an explicit outbound action. Never implement purchasing, reselling or access bypass.
- Optional watch and planner actions conditional on functional backend support.

### 4.3 AI Assistant (P0)

- Conversational interface with accessible message composer, localized prompts, cancel/retry behavior when contract supports it and clearly labeled pending/error states.
- Example intent: “Tìm concert miễn phí ở Hà Nội cuối tuần này, ưu tiên vé đứng và ngân sách dưới 200.000 đồng.”
- Display truthful execution states supplied by the orchestration API: intent, search, official source retrieval, verification and synthesis. Do not fabricate progress or claim a tool ran without backend evidence.
- Render sourced event recommendations as actionable cards; explain match criteria and limitations.
- Display claim/source links and timestamps; unsafe content is rendered as text, not executable HTML.
- Handle incomplete queries, no-match results, provider failure, quota limits, timeout and stale cache honestly.
- Support user-language answers in VI/EN. Lead owns actual AI/search production verification.

### 4.4 Watchlist (P1)

- Saved event list, last verified status, last-check time and next check only if supplied.
- Historical changes and notification status only if returned by the API.
- Explicit opt-in/out for monitoring; allow remove/disable and preferences when supported.
- Confirm persistence and alert creation only after successful backend acknowledgment. Never imply notifications were sent if not verified.
- Respect session/owner authorization and user privacy.

### 4.5 Trip Planner (P1)

- Inputs: event, origin, transport preference, budget and user-editable optional expense categories.
- Outputs: itinerary, estimated travel/time, ticket cost, additional expenses, total, remaining/exceeded budget, and feasible alternatives where supported.
- Clearly distinguish verified ticket prices, user-entered costs, estimates and unknowns. Include currency, units and source timestamps if applicable.
- Unknown amount is not zero; if total is incomplete, label it explicitly.
- Do not imply current fares, live traffic or guaranteed availability without supporting data.

## 5. Ticket status presentation

Use the controlled backend values from PROJECT_PLAN.md, not a client-generated availability inference.

| Contract value | Vietnamese UI | English UI | Semantic treatment |
|---|---|---|---|
| AVAILABLE_VERIFIED | Đã xác minh còn vé | Availability verified | Success; authorized explicit evidence at observation time |
| ON_SALE_UNVERIFIED | Đang bán — chưa xác minh còn vé | On sale — inventory unverified | Warning; not proof of remaining inventory |
| UPCOMING_RELEASE | Sắp mở bán | Upcoming release | Informational; source-backed schedule |
| SOLD_OUT | Hết vé | Sold out | Critical; explicit evidence |
| CLOSED_OR_ENDED | Đã đóng hoặc kết thúc | Closed or ended | Neutral; verified closure/end |
| UNKNOWN | Chưa xác định | Unknown | Neutral; unavailable, ambiguous, stale or conflicting evidence |

Each consequential status displays source, observation timestamp and relevant explanation. Status can change after checking. Do not treat a purchase button, snippet or generic ticket link as confirmed inventory.

## 6. API integration and ownership

The lead and backend owners establish the shared API contract after opening. Confirm endpoints, request/response schemas, error format, locale, currency, pagination, session/auth requirements, ticket/evidence types, timestamp format, nullable fields and streaming/progress semantics before integrating. Do not invent or unilaterally change API responses.

- Frontend owns app pages, UI components, styles, view-state adapters and UI tests.
- Controller, AI orchestration, source retrieval, ticket verification, persistence, watchlist and planner business logic belong to the other assigned accounts.
- Coordinate shared package/config changes with the lead; avoid modifying files owned by other agents.
- Never put credentials, provider tokens or private information in the frontend bundle or test fixtures.
- Mock data may be used after opening for contract-driven local tests, explicitly labeled and never represented as live data.
- Use safe link handling; render external snippets as text. Backend owners handle URL validation and SSRF protection.
- Respect rate limits; do not make uncontrolled retries or repeated background polling for ticket status.

Suggested component groups: navigation/layout, UI primitives, event cards, filter controls, ticket-status badges, evidence/source cards, chat message and tool-state presentation, Watchlist controls, Planner forms and budget summary, shared API adapter, localization and frontend tests. Exact paths will follow the agreed scaffold.

## 7. Candidate frontend stack

| Technology | Proposed purpose |
|---|---|
| Next.js App Router + React + TypeScript | App framework, components, shared typing |
| Tailwind CSS | Responsive styling |
| shadcn/ui (if agreed) | Accessible component foundations |
| Lucide React | Consistent icons |
| next-intl (if agreed) | Vietnamese/English localization |
| TanStack Query (if needed and agreed) | API data states/cache |
| Zod (if agreed) | Runtime validation where boundary data needs it |
| Vitest | Unit and component tests |
| Playwright | Browser smoke and end-to-end tests |

These are proposals, not installed dependencies. Prefer the lead's chosen stack and a minimal set of dependencies to avoid duplicate solutions and time-consuming integration.

## 8. UI state and accessibility requirements

Every API-driven page or interaction needs explicit states:

| State | UX behavior |
|---|---|
| Loading | Skeleton or accessible progress message; do not display fabricated results |
| Empty | Explain no matches/saved content and offer a relevant next action |
| Error | Actionable localized message with retry if appropriate |
| Quota/rate limit | Honest limit message; respect retry guidance |
| Partial data | Display verified fields; show missing/unknown fields explicitly |
| Stale | Show timestamp and stale-data warning; do not claim current inventory |
| Success | Show confirmed outcome only after acknowledgment |

- Responsive check at narrow mobile, tablet and desktop widths; no horizontal overflow on the main layout.
- Keyboard navigation and visible focus; meaningful headings, labels, button names and semantic landmarks.
- Screen-reader-friendly status messages; avoid over-announcing streamed content.
- Color contrast and tactile target sizes, reduced motion, localization including date, time, money and pluralization.
- Use Asia/Ho_Chi_Minh where appropriate, with event timezone made clear; handle translated text expansion.

## 9. Relative 41-hour development plan (after official opening)

| Hour range | Frontend deliverable |
|---|---|
| 0–3 | Pull latest main; reconfirm rules; agree API contract, dependencies, file boundaries, design direction and acceptance criteria |
| 3–8 | Design system, navigation, localization foundation, Discover page and event cards |
| 8–14 | AI Assistant and Event Detail, source evidence, ticket badges, P0 integration |
| 14–24 | Stabilize P0; implement Watchlist and Trip Planner if backend contracts work |
| 24–32 | Responsive and accessibility pass; state/error/quota handling; integration and regression tests |
| 32–37 | English demo support, screenshot preparation and polish |
| 37–41 | Final smoke tests, scoped fixes, verified handoff to lead and submission support |

P0 must be stable before adding P1/P2. This schedule is a plan, not a claim of progress.

## 10. Test and acceptance checklist

- [ ] Confirm official start and rules; all work created within allowed window and disclosed as required.
- [ ] Confirm shared API contracts and frontend file ownership.
- [ ] Discover filters, date/time/currency, empty results and cards work.
- [ ] Event Detail renders all six ticket statuses and associated source evidence correctly.
- [ ] AI Assistant renders actual responses and link citations; handles no-match, timeout and quota exhaustion.
- [ ] Watchlist and Trip Planner work with the agreed APIs if shipped; no simulated success.
- [ ] Validate VI/EN labels, mobile/tablet/desktop, keyboard focus and accessibility.
- [ ] Test missing/invalid fields, stale and conflicting evidence, price unknown, duplicate results and network errors.
- [ ] Run available lint, TypeScript checks, unit/component tests, browser smoke tests and production build.
- [ ] Pull latest main before starting and before push; resolve only owned-file changes and coordinate shared conflicts.
- [ ] Commit scoped frontend changes to main, never force push, and verify commit SHA.
- [ ] Report files changed, exact checks run and their results, remaining limitations, and any integration blockers.
- [ ] Lead validates actual real AI/providers and deployment. No Vercel/Cloudflare sign-in or deployment by the UI account.

## 11. Competition demo flow

Use real verified data in the final demo: a missed registration problem → natural-language request → sourced search and ticket check → event detail evidence → watch opt-in if functional → affordable itinerary. Show uncertainty honestly. Provide English narration/captions and preserve the distinction between verified and estimated values.

## 12. Current status

- [x] Frontend scope, design direction and implementation plan documented.
- [ ] Official start reconfirmed at kickoff.
- [ ] API contract and file boundaries agreed.
- [ ] Implementation, live API tests, production build and deployment — intentionally not started.

No implementation is included in this document. Start coding only after the official coding window opens and the lead confirms task ownership.
