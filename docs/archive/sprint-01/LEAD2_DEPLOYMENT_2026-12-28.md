# Tech Lead #2 — deployment and agent allocation
Date: 2026-12-28 (Vietnam time)
## Production baseline
- Vercel project: `eventlink-ai` (new, distinct from legacy `uniagent-ai`), Hobby team `dinhvien04s-projects`, Next.js, Node 24.x.
- Public URL: https://eventlink-ai.vercel.app
- Production deployment: `dpl_Btm9xiZY8b4WQu8s3aB1dZAYtXSk`, READY, built from main commit `630b412ce84a1c9723ce8a01e74b99c584d6849d`. GitHub CI [run 52214820406](https://github.com/dinhvien04/EventLink_AI/actions/runs/52214820406) completed successfully for that commit.
- Live HTTP GET smoke: /, /assistant, /planner all 200; /api/watchlist 503 WORKSPACE_UNAVAILABLE (no database environment configured). No environment variables configured in this new project at time of smoke. No production writes, secrets, provider calls, cron activation, migrations or paid-plan changes. Error/fatal runtime-log grouping returned no entries; no log drains configured.
- Deployment was made from the exact GitHub repo/commit via Vercel API. The project metadata did not confirm persistent Git auto-deploy linkage (repo filter returned no projects); Lead must verify Settings > Git connection before relying on automatic redeploy. Do not create a second Vercel project. Redeploy specific reviewed commits as needed.

## Coding-agent allocation (start now)
- **Agent A — GitHub only:** [Issue #2](https://github.com/dinhvien04/EventLink_AI/issues/2). Frontend: cold-start detail, persisted state/unknowns, privacy notice, consent, accessibility, E2E. Own frontend/contracts/tests; coordinates API shape with B.
- **Agent B — GitHub only:** [Issue #3](https://github.com/dinhvien04/EventLink_AI/issues/3). Backend: shared C event gateway on public POST endpoints, quotas/error mapping, GET /api/events/[id] read-only persisted catalog, cold starts, official corroboration. Own event/search server and API tests. No live credentials needed.
- **Agent C — GitHub + Neon:** [Issue #4](https://github.com/dinhvien04/EventLink_AI/issues/4). Existing Neon schema drift and readiness (metadata only), isolated live integration tests, workspace quota/privacy/watch validation; coordinate with B after integration. C owns db/watchlist/planner/impact and tests. No production migration or credential changes without authorization.
- **Tech Lead #2:** Vercel and Cloudflare, protected production config, integration review, CI verification, actual bilingual provider/model smoke tests, cron rollout after quotas. Keep keys only in the designated secret store, never chat/GitHub/browser client bundle. No production AI/cron until reviewed provider budget and safe activation.
- [Issue #1](https://github.com/dinhvien04/EventLink_AI/issues/1) remains the shared coordination issue. All code agents read latest main, work scoped files only, test and commit/push non-force, report SHA/test evidence/limitations, update own dated handoff and assigned issue.

## Approved additive contract (A/B coordination)
GET /api/events/[id] -> success `{ok:true,data:{event:Event}}` with C's persisted, source-aware public catalog snapshot; 400 malformed, 404 missing, 503 unavailable; no provider fallback or private/internal fields. Preserve UNKNOWN on stale/unsupported current status. A implements matching response validator and offline/error states; B owns actual server route. C reviews safe projection/integration. No incompatible change to shared v1 contract.

## Next release gate
1. B wires retrieval gateway and C confirms isolated live Neon behavior.
2. A finishes UX and verifies fixture/regression tests.
3. Lead configures production-only pooled DATABASE_URL, WORKSPACE_DB_PROVIDER=neon and scoped provider/model keys via secret store; explicitly confirm Cloudflare billing/free allocation and reviewed model. Enable AI only after safe smoke. Leave WATCH_CRON_ENABLED off until authorized authenticated schedule tests and quotas.
4. Review exact merged commit and green CI, deploy, validate production GET/POST flows and limits, then update status. Do not present the baseline deployment as fully functional discovery, persistence or inference.
