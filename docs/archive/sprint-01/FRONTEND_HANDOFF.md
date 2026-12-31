# Frontend handoff — Code for Humanity

Updated 2026-12-28 (Vietnam time). The active requirements are in [PROJECT_PLAN.md](../../../PROJECT_PLAN.md); this document reports frontend scope only. Earlier United Hacks V8 UI proposals are superseded.

## Scaffold and shared interface

- Bootstrap commit: `1851b2a0344f75d18bedade65ee9742de059e104`.
- Next.js 16.5.3 App Router, React 19.3.1, TypeScript 5.9.3, npm lockfile; Node >=22.16.
- Standard success/error envelope and shared data types: `src/contracts/eventlink.ts`, [API_CONTRACT.md](../../architecture/API_CONTRACT.md). Agents B/C/lead own the server implementations. No backend route, credentials or deployment changes in the frontend commit.
- UI MVC view: app routes and components, client-side formatting/validation/API boundary helpers; backend controllers and models remain owned separately.

## Implemented frontend

| Route | Implemented behavior |
|---|---|
| / | Discover, keyword/city/category/date/price/free/access filters, real API request, result cards, source links, freshness, empty/error/loading |
| /assistant | VI/EN composer, session history, reported tool trace, evidence and recommendation cards, quota/error states |
| /events/[id] | Session-retrieved event snapshot, ticket offers, official links, accessibility evidence, explicit recheck, consent-based watch creation |
| /watchlist | Session-bound GET/DELETE, response-confirmed results only; last/next check, ticket status, changes |
| /planner | User-entered budget, ticket/travel/extra costs, time and constraints; on-device subtotal/unknowns, service plan results and evidence |
| /impact | Baseline minus comparison cost/time calculation, estimated vs user-recorded basis, consent, GET/POST/PATCH/DELETE |

Design: original light-first interface with a deep-green accent, responsive navigation and cards, system fonts and no remote decorative imagery. Local language preference (default Vietnamese) and optional reduced-decoration data saver; interface labels are bilingual, source excerpts and server-generated claims retain original language. Reduced-motion preference, semantic form controls, keyboard focus, skip link, status announcements and text-based status badges.

The app does not generate fallback event or AI data. Only API-retrieved events are stored in the current tab's sessionStorage, capped at 40 for Event Detail navigation. A direct external link without cached data explains the limitation and returns the user to Discover. The shared v1 contract has no event-detail GET endpoint; adding one requires coordination with B/lead. A displayed availability-verified badge additionally requires authorized linked evidence and a check timestamp. Ticket availability can change after observation.

Local planner/impact arithmetic is based on user inputs, not verified travel quotes; blank amounts remain unknown and do not silently count as zero. Persistence and watch monitoring only show confirmation from the service, never fabricated success. Alerts, live AI, provider retrieval and database persistence require the other owners' implementations and real production tests.

## Verified checks

Environment: Node 24.24.0, npm 11.21.3, local Chromium via Playwright. Browser fixtures are explicitly labeled synthetic and injected only by tests, never used as app fallback.

| Command | Result |
|---|---|
| npm run lint | PASS |
| npm run typecheck | PASS |
| npm test | PASS, 9/9 frontend/contract unit tests |
| npm run build | PASS, all six frontend routes and Next not-found page |
| PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium npm run test:e2e | PASS, 9/9 browser tests |

Unit checks cover missing/zero amounts, signed impact differences, safe source URLs, timestamps, six ticket statuses, authorized evidence, malformed payloads and API failures. Browser tests cover desktop Discover/detail, source-backed Assistant, quota/unavailable backend errors, mobile layout, bilingual switch, keyboard skip link, explicit Watchlist consent and removal, planner partial total, and impact save/edit/delete. Automated axe scan of Discover reported no violations in the specified WCAG 2/2.1 A/AA rules; this is not a claim of full accessibility compliance. Visually reviewed Discover at 1440px desktop and 390px mobile.

The runner's built-in Chromium launcher lacked a binary, and Playwright's official CDN was unavailable, so the browser test used an ephemeral Chromium binary from an independently installed npm package. The repository does not require that package; normal environments can install Playwright Chromium using `npx playwright install chromium`, then run `npm run test:e2e` after a successful build. The npm environment emitted harmless config/module-type warnings during checks. Manual screen-reader and real low-end device testing remain outstanding.

## Run locally

```sh
npm ci
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

## Remaining integration

- B: actual search, read, event normalize/dedupe, evidence and verification endpoints.
- C: session persistence, planner and impact endpoints, watch scheduling and notifications.
- Lead: real Workers AI and providers, production quotas/security, deployment, live bilingual acceptance, demo.
- Joint: contract compatibility smoke after all endpoints land; manual screen-reader tests, testing on a low-end physical device, and production performance/actual event data verification. No live service or deployment is claimed by this handoff.
