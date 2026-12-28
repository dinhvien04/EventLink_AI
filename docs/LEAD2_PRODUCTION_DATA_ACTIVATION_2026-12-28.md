# Tech Lead 2 — Production data activation rehearsal (28 Dec 2026)

Base: integrated main 94550eccc4db506c7d2a3af59301b74240125f7c, PR #32. **HOLD production** — not a release or source authorization.

## Live read-only findings

- Vercel eventlink-ai, Hobby, production build dpl_7TMGxqsJ57vE7Em4rZgeYquEWM53 READY on exact SHA. https://eventlink-ai.vercel.app/ returned 200; GET /api/catalog/events?limit=6 returned 503 ("Danh mục sự kiện chưa được kích hoạt."). No mutating production API invoked.
- Neon EventLink AI / main / neondb (project odd-surf-27396771, branch br-empty-bird-bs41ckgy): 0 canonical events, 0 concert registry sources, 14 workspace tables consistent with 0001–0002. No catalog fold/import ledger (0007), discovery jobs (0008), or concert notice queue (0006). eventlink_runtime absent. Inspection login neondb_owner is NOT proof of the role in Vercel's hidden DSN. Full runtime grant file references 0003–0006 tables and cannot be applied as-is to baseline+0007+0008.
- Vercel production key names include DATABASE_URL, WORKSPACE_DB_PROVIDER, TAVILY_API_KEY, EXA_API_KEY and EVENTLINK_PROVIDER_CALLS_PER_MONTH=3000. Sensitive values not read. No catalog/discovery flags, reviewed hosts, provider/source grants or CRON_SECRET listed. Flag alone cannot populate data.
- December internal counters: shared 21, Tavily 12, no Exa or automatic lane row. Legacy usage counts as interactive. This is NOT external billing confirmation. Code uses Tavily basic and Exa lite (no paid content endpoints), 1000/2000, 600 automatic/2400 interactive, 3000/month, 120/day. Verify account entitlement, actual provider credits, scheduled terms and paid overage disabled. Public pricing https://www.tavily.com/pricing and https://exa.ai/pricing/.

## Isolated live rehearsal (no production copy or writes)

Existing nondefault branch lead2-sprint4-runtime-review-20261228; new database eventlink_catalog_test_lead2_activation_20261228. Owner used only for isolated schema/manual test import; actual restricted login eventlink_runtime_p1_verify for runtime. Applied committed 0001,0002,0007,0008; table counts 10,14,15,16 respectively. Reapplied 0007/0008 successfully. Accent fold "ha noi da nang". Applied baseline grants before 0003/0004 section and 0008 delta to isolated login. Verified schema CREATE=false, queue INSERT=true, queue DELETE=false, source enabled UPDATE=false, import ledger SELECT=false. Guard workspace_catalog_test_guard='eventlink-catalog-test-v1'.

Four real manually verified test-only events (UTC+07; no poster/description copying or invented inventory):

| Observation | Date/time in 2027 | Venue/city | Official source |
|---|---|---|---|
| Vietnam Expo | 13 May 09:00 to 15 May 15:00 | Vietnam Exposition Center, Hà Nội | https://vietnamexpo.com.vn/en/general-information/ |
| VIFA EXPO | 26 Feb 10:00 to 1 Mar 17:00 | WTC EXPO and SKY EXPO, HCMC | https://vifaexpo.com/general-information-vifa-expo/ |
| Breakfast Talk: Team Alignment for 2027 | 7 Jan 08:30–10:00 | CCIFV Office, HCMC | https://www.ccifv.org/en/events/upcoming/event-details/event/hcmc-breakfast-talk-cfvg-aligner-ses-equipes-en-2027-transformer-la-strategie-en-action-collective.html |
| Hội thảo Du học Singapore 2027 | 9 Jan 13:00–17:00 | Saigon Prince Hotel, HCMC | https://duhocvietphuong.edu.vn/su-kien-moi-nhat-hoi-thao-du-hoc-singapore/ |

Public identity facts reviewed 28 Dec. The last organizer explicitly advertises free admission with prior confirmed registration and limited seats; stored 0 VND only there with UNKNOWN status and no booking URL. Breakfast Talk is free for members only, not marked free; all other offers omitted. Expo opening hours vary by day. The first/final event bounds do not mean continuous operation.

Four disabled registry sources and private test payload: existing import repo returned four imported, exact replay four replayed, four unique catalog records, one free record. Test reviewRef pointed at base only as rehearsal binding, NOT Principal's approval of the payload. No recurring or production republication rights inferred. Private artifacts and credentials not committed. Do not copy isolated DB, fixture grants or counters to production.

- Actual Postgres runtime + Next production build local HTTP with provider keys unset: root 200; catalog 200/4 records; freeOnly 200/1; search POST 200/Vietnam Expo (searchSource catalog); disabled cron 503. Controller with configured-but-failing provider spies also 200, zero provider/source calls, unchanged provider counters. Isolated live HTTP, not production outage or browser screenshot.
- Actual PostgreSQL queue clock: 05:59 ICT no new jobs, 06:00 eight tasks, seven complete and one retry; repeated same day no reseed, fourth failed attempt dead letter, expired lease replacement rejects old/duplicate ack. Empty simulated results, no synthetic event created. Actual quota repository tested in future isolated fixture periods, priority, lane caps and concurrent final-credit reservation enforced. No real provider call.
- Exact main CI push run 52340719167 success including browser fixtures. Local main lint/typecheck/build pass; Node 223 pass/0 fail/12 skips. Initial local build failed on symlinked node_modules; physical copy fixed environment. No production acceptance test yet.

## Candidate sources and rights blockers

No production source authorized. Public pages verify facts, not unattended collection/storage/display rights. Obtain applicable terms or written permission for manual factual storage/display separately from scheduled read/store/display. Store approval evidence outside GitHub; do not fabricate approval refs.

- Concert: HBA Show Xuân Thì (Ticketbox event 26977, 12 Feb 2027) indexed seller page, direct verification incomplete. Hold; https://mcp.ticketbox.vn/terms prohibits scraping at scale.
- Festival & concert: Sao Nhập Ngũ Festival & Concert Day 4, 1–2 Jan 2027, Hà Nội, https://vticket.com.vn/sao-nhap-ngu-day-4-hn and https://bvhttdl.gov.vn/mo-rong-trai-nghiem-voi-mo-hinh-festival-concert-quy-mo-lon-20260228171222487.htm. Festival free, separate concert paid/limited giveaway. Do not mark concert free. Ministry attribution notice does not grant unattended collection. Hold for exact occurrence/time and rights.
- Sports: https://rundanang.com/en/2027-race-info/ March 21 2027, Biển Đông Park, Đà Nẵng. Page still contains 2026 detailed schedule; do not invent 2027 clock. Hold.
- Academic/central: https://engagingwithvietnam.org/ewv-16/ Feb 25–28 2027, Huế. Date range only. Current canonical catalog stores timestamp or null, date-only display/filter remains follow-up; avoid fabricated midnight.
- Workshop Điện Biên: https://vacc.org.vn/vacc-2027-workshop-call-for-contributions-deadline-23-november-2026/ Jan 8, 2027, restricted audience; no submission fee not proof of free admission.

## Approval-gated rollout — NOT executed

1. Obtain explicit owner approval for exact project/branch/database and additive 0007 then 0008. Re-read schema/count/role and capture restore timestamp + LSN in owner-controlled record; check Neon recovery window (current 6 hours) and free plan limits. No additional compute/backup branch or paid upgrade without approval. Apply exact committed migrations individually transactionally on direct admin connection; verify fold/indexes/ledger/jobs. No automatic DELETE, DROP or restore.
2. Catalog+jobs do not depend on 0003–0006. Leave notification flags off; no 0003–0006 without separate authorization. For least privilege review base grants in ops/neon/runtime_role.sql before "-- 0003/0004", plus ops/neon/event_discovery_runtime_grants.sql. NOLOGIN initially, secure separate login provisioning, no elevated role membership, schema CREATE, ledger access, source registration, job DELETE. Role conflict: stop, never broaden automatically. Verify public grants and all existing enabled paths before switching production DSN; Preview separate isolated DB. Preserve old config/secret securely for rollback. Do not deploy admin DSN to Vercel or CI.
3. Separate explicit owner and Principal approval required for source registration/import and each exact manual-use source. Enroll exact disabled kind=event sources on admin connection only, immutable sourceId and occurrence mapping. Verify rights, dates, evidence, no invented inventory. Review detached payload JSON {version:1,items:[...]}, SHA-256 bytes and reviewer commit URL (commit attests digest; no self-referential manifest commit). New production CLI is a REVIEW CANDIDATE, not authorized merely by merging PR. It reuses existing importer, requires exact pinned target endpoint/db/login, private approvals, payload digest and expiry, exact source grant. It cannot establish actual review/permission on its own: human must verify out-of-band evidence. No crawling or source enrollment.
   Approval record format in src/server/db/catalog-activation.ts: version=1, action=production_catalog_manual_import, target=CATALOG_PRODUCTION_TARGET (recheck current control plane), ownerApprovalRef, approvedAt/expiresAt (canonical UTC, max 24h and 5m remaining), payloadSha256, reviewRef, sources=[{sourceId,sourceUrl,scope:"manual_store_display",permissionRef,expiresAt}]. Files 0600, keep privately. **After approval only**, on authorized operator host with exact reviewed host env:
   
       EVENTLINK_CATALOG_PRODUCTION_IMPORT_ENABLED=1
       EVENTLINK_CATALOG_PRODUCTION_ADMIN_URL_FILE=/secure/prod-admin-url
       EVENTLINK_CATALOG_PRODUCTION_APPROVAL_FILE=/secure/owner-approved-import.json
       node --experimental-strip-types scripts/import-reviewed-catalog-production.ts /secure/reviewed-payload.json
   
   Export the three variables privately before invocation. No automatic import on CI/startup. Each item atomic, exact replay safe; inspect ledger on ambiguity; do not blindly retry.
4. After verified approved import, separately authorize Production-only reviewed host allowlist, EVENTLINK_CATALOG_DB_FIRST_ENABLED=1, WORKSPACE_DB_PROVIDER=neon (verify privately first), preserve provider keys and 3000 cap, redeploy. Keep discovery flag/cron off. Test catalog, search hit/miss, detail, filters, browser and unchanged provider counters on hit. Use isolated preview with keys unset for outage smoke; do not delete/rotate production keys just to test.
5. Automation later: 0 23 * * * UTC = 06:00 ICT following day. Hobby legacy Cron can arrive 06:00–06:59, daily-only (https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs). Verify current schedule plan; no paid upgrade. Separate consent for provider/source manifests, explicit trusted hosts, CRON_SECRET, enable flag and registration; one authorized bounded smoke before schedule. Retry/dead-letter may wait/expire on daily cadence; no fabricated source grants or external delivery.
6. Rollback: turn catalog/discovery flags off and redeploy known READY preactivation build/config with approval; stop schedule if later enabled. Leave additive schema/data intact. Revert DSN to securely retained prior value only on approval. If bad imported data, stop display, identify exact source/ledger IDs, obtain review for correction; no bulk DELETE or branch restore automatically.

**HOLD:** production remains at zero and catalog 503. No production database, role, source, flags, cron, deployment, plan or provider changes executed. Owner and Principal approve next steps. All-category change/notification continuity remains separate.
