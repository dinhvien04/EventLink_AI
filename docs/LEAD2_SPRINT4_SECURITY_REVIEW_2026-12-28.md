# Sprint 4 scoped security review — Tech Lead 2

Scope: pinned #24/#25/#26 integrated candidate and #18 grant changes. Review of SQL role, source fetch/approval, scheduler access, private notification API and rendered notification UI; no production penetration test. All fixtures synthetic. No secrets accessed in production.

## Release risk / findings

1. **High operational reliability — pending decision, not a claim of a security exploit.**
   `src/server/notifications/committed.ts:96-104` commits snapshot before independent fanout; `src/server/db/concerts/sync.ts:128-140` may break continuity on failure. A process crash can lose notices without a durable candidate retry worker. A/C asked in #24/#25 to propose durable bounded recovery, with revocation/expiry and dedupe at retry. Hold smart activation.
2. **Medium defense-in-depth — shared runtime database role.**
   `ops/neon/runtime_role.sql` intentionally grants SELECT to 17 application tables; the application owner filters are not tenant RLS. Compromised runtime connection could read other owners' data. Preserve server-only DSN, do not expose generic SQL; separately review RLS/role separation if required. No direct external delivery-table access.
3. **Medium defense-in-depth — header policy not proven on preview/production.**
   `next.config.ts:3-5` disables powered-by header, but does not define global CSP/frame/referrer policy here. API response helpers use no-store/nosniff. Verify deployed edge headers and design CSP/frame-ancestors in separate review rather than deploy untested policies or break Next hydration. No claim of a production header audit.
4. **Release gate — source authorization.**
   `src/server/notifications/committed.ts:16-25` requires exact source/URL/property approval and explicit flag. No approved live Vietnam authority verified, and the Ticketmaster pilot is Singapore-only. Keep flags and source activation disabled until rights and live smoke reviewed.

## Verified security checks on isolated or fixture code

- Runtime flags lack admin/BYPASSRLS/CREATE; nine actual permission-denied SQL probes (SQLSTATE 42501), append-only observations, source admin denied, no access to external delivery tables, column-limited preference/snapshot identity.
- Unit/integration cases for SSRF, DNS rebinding, redirect substitution, robots/retrieval bounds, disabled or unauthenticated cron (before DB), safe API response projection, bounded input, quotas, stale/invalid evidence, cookie-based ownership and privacy erasure.
- Real restricted Neon controller negative checks: cross-owner read receipt -> 404, cross-origin PATCH -> 403, ownerId injection -> 400, erased owner -> no_session. No email/SMS/push.
- Notification frontend uses React escaped text and safeUrl on source links; source claims validated server-side; API consumes runtime-validated shape. Browser a11y is separate from security; no claim of exhaustive dynamic security scanning.
- `npm audit --omit=dev --audit-level=high --json` exit 0, 0 findings returned at check time. This is registry advisory coverage only, not proof of absence of vulnerabilities.

Do not treat these results as authorization to activate external services, deploy or change production secrets. Final CI and exact SHA in #12 / integration PR.
