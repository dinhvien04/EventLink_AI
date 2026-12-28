# Round 3 Lead #2 — R3-L1: exact sale evidence

Base main `441ac60b1c570c9b924a690a625d9344cf55545d`, PROJECT_PLAN §15.2.
This is application code, independent of runtime provisioning draft #18,
Agent B #19 and Agent A #20. No contract, collector, UI, migration, secret
or deployment settings changed.

## Problem and implementation

The collector emits `ticket_sale_start` with canonical excerpt
`Offer.availabilityStarts=<UTC ISO instant>`. Previously `sync.ts` and
`catalog.ts` only checked the claim name; a different metadata timestamp
could be saved and exposed in the calendar. A malformed optional timestamp
could also interrupt metadata persistence after saving the canonical event.

- Shared server verifier binds the supplied timestamp to *all* retained
  current reviewed authoritative sale claims with the exact structured UTC
  excerpt; confirms source host/type, canonical HTTPS URL and observation
  time within the two-minute ingestion boundary. Missing, invalid or
  contradictory evidence cannot authorize a sale reminder.
- Sync persists the concert and offers even if optional sale metadata is
  invalid, stores null sale time, removes rejected sale claims/references
  and reports `SALE_EVIDENCE_INCOMPLETE` (partial, not successful sync).
  The existing lease, source budget and history remain in force.
- The read-only API rechecks the exact metadata snapshot and requires the
  matching canonical public evidence (ID, source URL/type, retrieval time,
  claim and excerpt). It projects only the matched current sale claims;
  older historical claims stay in storage. Inconsistent legacy rows return
  null rather than exposing an unsupported date to UI or catalog AI tools.
  This is an announced schedule, not proof of live inventory.
- No fixtures, source records, credential changes or role grants were
  applied to production. No direct-provider or AI calls during tests.

## Verification

Two new regression cases reproduced the old behavior (red: 2 failed).
After the code change: targeted workspace concert suite 7/7 passed.
Cases cover mismatch, conflicting claims, missing excerpt, invalid date,
unreviewed or stale source, valid exact evidence, legacy row mismatch,
new sale announcement vs old stored claim, and mismatched canonical row.
Real collector code also traverses synthetic JSON-LD -> SQLite-backed
storage -> catalog response and verifies exact UTC sale-start evidence.

Fresh local full checks: lint/typecheck/build passed, 116 Node tests
(111 pass, 0 fail, 5 intentionally skipped opt-in Neon tests).
Local Playwright was attempted but Chromium launcher cannot find its
actual /usr/lib/chromium/chromium binary; all 24 fixtures failed to launch,
not application assertions. Require exact-head GitHub CI browser run.
No real Neon or collector/live-source acceptance claimed.

## Integration gate

At implementation start #19 and #20 were still the reviewed heads with
R3-B1/B2 and R3-A1 defects. Do not merge them until agents correct those
defects and report new heads. Keep draft #18 separate pending authorized
role validation. Include this scoped fix in the combined integration
commit, then retest collector -> public catalog -> calendar export
against corrected A/B code and run complete CI before production release.
No scheduler activation, source enrollment or Cloudflare inference here.
