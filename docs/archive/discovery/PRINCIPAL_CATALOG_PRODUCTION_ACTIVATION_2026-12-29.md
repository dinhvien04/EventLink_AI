# Catalog production activation — 2026-12-29

Owner approved additive migrations 0007/0008, restricted role, and enabling the production catalog, with cron disabled.

- Target: Neon project odd-surf-27396771, branch br-empty-bird-bs41ckgy, database neondb. Restore point recorded before migration: 2026-12-29 08:03:56.420701 UTC, LSN 0/1E5BDA0 (six-hour retention at preflight).
- Applied 0007 and 0008 transactionally; 16 public tables, empty events and discovery jobs, verified Vietnamese fold function.
- Restricted eventlink_runtime role: independent login, no superuser, CREATE, BYPASSRLS, source activation, job deletion or import-ledger reads. Driver authenticated as that role and read the empty event table.
- Production-only WORKSPACE_RUNTIME_DATABASE_URL takes precedence over DATABASE_URL. Keep the original write-only secret intact for rollback. Empty/invalid explicit runtime credential fails closed. Do not set the runtime URL in D1 or use a NEXT_PUBLIC variable.
- Set EVENTLINK_CATALOG_DB_FIRST_ENABLED=1 only with the tested runtime release; keep discovery and cron disabled. Preserve provider credentials and existing quota. Old deployments remain immutable; rollback to the previous known-good deployment, with the separate flag/credential config reviewed before any further redeploy.
- Neither the 11 discovered leads nor Ticketbox's request for contact details establishes production data rights. No source enrolled, data imported or crawler scheduled. A separate exact-source/payload approval is required by the production import runbook.
