# EventLink AI — regression / security review (2026-12-29)

Base reviewed: main `94550ec` (PR #32 integrated nationwide discovery).
Scope: source review, local production build, synthetic SQLite/provider/model fixtures, and actual local HTTP route handlers. No frontend changes, live Neon, production credentials, paid provider calls, deployment, or load attack. Findings below describe app code, not an assessment of the production edge configuration.

## Release findings (prioritized)

### QA-01 — Medium / P1, confirmed: revoked source authority is inconsistent
- **Rule:** NEXT-INPUT-001 / evidence trust boundary.
- **Evidence:** `src/server/db/catalog-search.ts:84–90` checks each stored evidence URL against the *current* trust policy; `src/server/events/controller.ts:206–215` calls `publicCatalogEvent(event, now)` without it. `src/server/events/catalog-view.ts:28–73, 83–113` canonicalizes URLs and checks stored source types and freshness, not current trust. The fresh detail projection can still label a revoked organizer as official and preserve stale authority for ticket claims. Concert list filters official/booking URLs at `src/server/db/concerts/catalog.ts:82–92`, but the projection and sale evidence are produced before that URL filtering.
- **Reproduction:** synthetic official organizer event persisted to isolated SQLite; source policy then empty. The same catalog returns no events, while detail returns the old fixture official URL. The following opt-in test is intentionally red on this main (exit 1, assertion expected null, actual fixture URL):
  ```sh
  EVENTLINK_TEST_STRICT_TRUST_REVOCATION=1 node --experimental-strip-types --test --test-name-pattern='QA-01' tests/events/persistent-api.test.ts
  ```
- **Impact:** a revoked source can remain presented to a user as official; freshness limits alone do not revoke identity/authority. This is not evidence that a real production source was revoked or exploited.
- **Fix owner:** backend/catalog. Apply one current-trust projection consistently to detail, concerts, sale proof/history, and AI/planner/watch read boundaries. Strip revoked source claims/URLs and downgrade ticket/accessibility status to unknown; keep historical audit trail internal. Re-enable strict test in CI after fix. No app code changed in this QA PR.

### QA-02 — Medium / P1, conditional: public catalog read capacity
- **Rule:** NEXT-DOS-001, NEXT-CACHE-001.
- **Evidence:** `src/app/api/catalog/events/route.ts:6–12` and `src/app/api/catalog/events/[id]/history/route.ts:6–10` read the DB on public GETs without an app-level request guard; `src/server/db/concerts/catalog.ts:110–112` constructs similarly direct public read handlers. `src/server/db/event-gateway.ts:84–86` catalog-first hit returns without the retrieval quota. Public reads are intentional and shouldn't consume provider quota.
- **Impact:** bounded results prevent unbounded response size, but do not bound repeat DB reads across instances. Cost/availability risk if no edge throttling exists.
- **Recommendation:** verify deployed WAF/edge limits and database query timeout; add a separate public catalog read guard (not paid provider quota nor a workspace session). Measure p95 and DB compute on a disposable environment. Edge controls not visible here; no load test against production.

### QA-03 — Low / hardening: browser security headers not visible in app config
- **Rules:** NEXT baseline §3.3, REACT-CSP-001 / REACT-HEADERS-001.
- **Evidence:** `next.config.ts:3–5` removes powered-by only; API response headers explicitly set no-store/nosniff (e.g. `src/server/db/session.ts:161–171`, `src/server/events/controller.ts:52–61`). No app-shell CSP/frame-ancestors or clickjacking protection found in repository config.
- **Recommendation:** check actual deployed headers first; if absent, introduce report-only CSP, review nonce/static-render and local media requirements, then enforce with frame-ancestors, nosniff and appropriate referrer policy. Do not loosen protection for cinematic video.
- **Limit:** platform/CDN headers may exist outside the repo; not a confirmed production exploit.

## Performance and functionality review

- Search: catalog-first tests exercise indexed SQL, no provider calls for catalog hits, provenance, city and bilingual normalization; P0 tests cover discovery under bounded source reading and unverified listing results. Public catalog query is limited to 20 candidates; correctness filters run after candidate selection, so sparse pages retain a cursor. `event-gateway.ts:84–92` currently falls back to web if the first catalog page is empty even when a cursor remains. Track this as a performance/recall risk: consider bounded additional catalog pages before reserving a live call; verify with a production-like fixture before tuning.
- Tavily/Exa: tests cover priority irrespective of registration order, explicit credit refusal vs transient 429/auth failures, cache hits, independent instances, UTC rollover, and atomic global 3,000/automatic 600/interactive 2,400 caps (daily 120); Exa must not become a fallback for a reader limit. Source reservations are distinct from provider credits.
- Reader: tests exercise DNS rebinding/mixed DNS, private/special IP rejection, redirect substitution, allowlisted exact URLs, robots and prompt-injection stripping; no real source requests.
- AI: fixture model/function tools, strict bounded inputs, deadlines, global/session quota, no arbitrary write tools, public results derived from tools; no actual Workers AI call.
- Concert/watch/notification: fixture catalog, sale/availability evidence, calendar logic, durable leasing, consent, owner isolation, erased workspace, dedupe, no false alert on stale/failed checks.
- Budget: arithmetic and unknown vs explicit zero, currency precision and false user-supplied evidence. HTTP regression covers manual planner without DB session and anonymous notifications.
- SQL: query values parameterized; catalog text/city/keyset/evidence indexes in `migrations/neon/0007_event_catalog.sql:6–15`; `src/server/db/catalog.ts:163–175` performs bounded bulk hydration rather than per-event queries. Legacy Concert Hub keyword query uses leading-wildcard LIKE against event title/artist JSON (`src/server/db/concerts/catalog.ts:63`), not the new full-text indexes; profile EXPLAIN on isolated Neon as volume grows. No verified production latency, Core Web Vitals, query plans or live quota metrics; not a penetration/load test or dependency advisory scan.
- Repository baseline: React text escaping, validated external URLs, secure HttpOnly workspace cookies in production, CSRF origin guard, no raw HTML or secret-prefixed public env found in reviewed application paths. These are controls observed, not a guarantee of absence of vulnerabilities.

## Tests and FE handoff

- `tests/ui/api-boundaries.spec.ts`: actual local Next HTTP, malformed/oversized JSON, cross-origin workspace writes, three cron authorization gates, manual budget, anonymous bell. No route mocking for these tests.
- `tests/ui/hero-regression.spec.ts`: synthetic catalog/search only; desktop keyboard/pointer operability, no implicit search, 320px/390px overflow and language, persisted data saver and reduced-motion CSS/video, video semantics and network/autoplay failure. Tests use the current Discover hero section and accessible controls; not a screenshot/pixel baseline or change to FE design.
- Main contains no videos or video asset and has a static hero. Two cinematic-specific cases explicitly skip when absent. FE must run the strict gate on its cinematic branch (it fails if the video is missing), and keep the test contract or update semantic selectors in the FE PR:
  ```sh
  EVENTLINK_EXPECT_CINEMATIC_HERO=1 npm run test:e2e -- tests/ui/hero-regression.spec.ts
  ```
- CI normally installs Chromium. Local launcher is present but its actual binary is absent and the CDN install attempt failed; browser tests cannot prove hero/mobile/video behavior in this executor. CI still needs to execute them, and cinematic video must be merged and the strict gate run. Local actual HTTP tests do not need Chromium.

### Measured local results

- Full Node fixture suite: **223 pass, 0 fail, 13 skip (236 total)**. Twelve skips require isolated Neon; one is QA-01, explicitly failed in a separate strict run.
- Lint, TypeScript, production build, and git diff check: exit 0.
- Local HTTP Playwright subset: **5/5 pass** against the production build.
- Playwright collection: 52 cases (5 HTTP, 47 browser). Initial full attempt before the last two HTTP additions: 3 HTTP pass, all 47 browser invocations blocked at launch by missing Chromium executable. CDN install failed; these are infrastructure failures, not asserted UI regressions or browser passes.

## Reproduction commands

```sh
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e -- tests/ui/api-boundaries.spec.ts
npm run test:e2e -- --list
npm run test:e2e
```

Use only synthetic fixtures, disabled provider/cron flags and no live connection strings for local QA. Live isolated Neon cases remain gated by their designated disposable-database URLs; do not point them at production. Tech Lead must run isolated database and authorized production smoke tests before release.
