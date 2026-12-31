> **Superseded for Sprint 4:** see [new runtime review](../sprint-04/LEAD2_SPRINT4_RUNTIME_REVIEW_2026-12-28.md). The current role script targets migrations 0001–0005; the observations and 14-table matrix below are historical. Do not use the old migration/grant sequence for the new schema.

# Round 3 / Issue #12 — runtime readiness (2026-12-28, Vietnam)

Base main: `45f9e2120d7e197e14f011afc1f072bf2c141c20`.
The only change since `d5e2da006` is PROJECT_PLAN.md §14. Agent B #16 and
Agent A #17 were open with no new branch or PR at this audit. This work does not
edit their scopes or the shared plan.

## Fresh read-only production observations

- Neon existing EventLink AI / main / neondb: 14 public tables, all owned by
  neondb_owner, no row-security policy enabled on them. The owner has CREATEDB,
  CREATEROLE and BYPASSRLS. No eventlink_runtime role was returned. Public schema
  permits PUBLIC USAGE but not CREATE; the DB grants PUBLIC CONNECT and TEMP.
  The notification trigger function is SECURITY INVOKER. The Vercel runtime
  login identity was not verified (sensitive DATABASE_URL intentionally unread).
- Canonical workspace_events, concert source registry, runs and observations
  all contain zero rows. No source is enabled, therefore no live catalog or
  successful live sync can be claimed.
- Vercel existing eventlink-ai production: READY on the above main SHA.
  Environment names only: DATABASE_URL, WORKSPACE_DB_PROVIDER,
  CLOUDFLARE_ACCOUNT_ID, EVENTLINK_AI_MODEL. No Cloudflare AI token or enable
  flag, no CRON_SECRET or concert/watch cron flags observed. No changes made.

## Candidate administrator SQL (manual; not a migration)

`ops/neon/runtime_role.sql` provisions a new NOLOGIN role with explicit DML
grants for the 14 tables. It deliberately fails if the role already exists.
Do not run it on production without explicit owner approval of the exact
operation, isolated test results, and a rollback/cutover plan. It does not
revoke or alter grants held by other roles. No credentials or connection
strings are embedded; do not use Neon Console/API default role creation,
which can grant neon_superuser. See
https://neon.com/docs/reference/compatibility and
https://www.postgresql.org/docs/17/ddl-priv.html.

All 14 tables require SELECT; data modification is limited to operations
in the current server code:

| Table(s) | Additional grants |
| --- | --- |
| events, offers, evidence, concert_meta | INSERT, UPDATE (upsert) |
| quota, impact, watch_targets, watches | INSERT, UPDATE, DELETE |
| sessions | INSERT, DELETE, UPDATE expires_at only (FOR KEY SHARE quota lock) |
| watch_changes | INSERT, DELETE (maintenance) |
| notifications | INSERT (invoker trigger), UPDATE read_at only |
| concert_sources | UPDATE lease/backoff/time fields only; no INSERT/DELETE or enable/URL edits |
| concert_runs | INSERT, UPDATE completion/status/result fields only |
| concert_observations | INSERT only (immutable through this runtime) |

No table ownership, elevated role membership, permanent schema/database
CREATE, TRUNCATE, or broad GRANT OPTION. The existing PostgreSQL PUBLIC TEMP
right is not revoked; changing PUBLIC permissions requires a separate
impact review. This is least privilege relative to the existing shared
server role, not tenant-level RLS. Current owner isolation is in the
parameterized server repositories. A compromised runtime still has
cross-owner SQL read capability: never expose direct SQL, a runtime DSN,
or this role to clients or model tools. A stronger tenant-level isolation
design would require a separate reviewed architectural migration.

## Test and rollout gates

1. Owner approves isolated branch creation/cleanup. Prefer schema-only;
   if the available API only clones data, request explicit approval for
   a temporary child with a newly created empty test DB instead. Never
   access copied private rows. Test only on the existing project, no plan
   change. Confirm branch and DB identifiers before each operation.
2. Apply 0001 + 0002 to the isolated empty database if needed. Apply candidate
   role grants with a migration/admin connection, adapting only the explicit
   CONNECT database name if the test uses a different DB. Allow administrator
   to SET LOCAL ROLE only in the isolated DB as required; never grant
   administrator membership to the runtime. Create a distinct marker:
   ```sql
   CREATE TABLE workspace_neon_test_guard(marker text PRIMARY KEY);
   INSERT INTO workspace_neon_test_guard VALUES ('workspace-runtime-role-test');
   ```
3. Supply isolated admin connection via a restricted local file (no chat,
   GitHub, or logs). Run
   ```sh
   EVENTLINK_NEON_TEST_URL_FILE=/restricted/test-url EVENTLINK_NEON_TEST_RUNTIME_ROLE=1 \
   node --experimental-strip-types --test tests/workspace/runtime-role.test.ts
   ```
   New test checks effective role flags, all 14 tables' read/no-TRUNCATE,
   source administration denial, append-only observations, actual
   application sync with fixture source, idempotent changed price history,
   notification fan-out, cross-owner read-mark rejection and quota erasure.
   Synthetic source adapter only; not real concert data. The test uses
   transaction-local SET ROLE and does not prove a separately authenticated
   login. Run the existing opt-in Neon tests in another fresh guard-equipped
   database/isolated branch; their fixture quotas and marker differ.
4. Obtain separate production approval before creating the role or changing
   credentials. Run reviewed SQL as the admin. Configure LOGIN/password
   through a secure owner-controlled session (e.g. psql password prompt,
   never an exposed tool argument). Confirm that actual new pooled login
   can read required objects, has no admin membership, and satisfies the
   tested matrix. Keep old deployment and secret recoverable until cutover:
   set new server-only sensitive DATABASE_URL on existing Vercel production,
   redeploy exact reviewed main, smoke catalog and consented workspace flows;
   restore prior secret/deployment if validation fails. Never rotate the
   old owner password automatically.
5. Wait for #16's exact source and automation permission; registry entries
   default disabled. Source onboarding needs explicit owner approval and a
   real one-shot bounded collection before cron registration. Cloudflare
   inference remains gated on scoped token, verified cost allowance and
   actual VI/EN smoke. No external delivery or automated purchase.

## Status of this change

Candidate SQL and opt-in regression test prepared, not applied to Neon.
Isolated role/grants and actual pooled login remain unverified until
authorized. No production role, credential, cron, source or schema mutation.

Local checks against the pinned main plus these three files:
lint, typecheck and production build passed. All Node globs: 115 tests,
109 passed, 0 failed, 6 opt-in Neon tests skipped (including the new test).
No claim of live-grant or browser verification from this run.
