# Round 3 release candidate — Lead #2 / Issue #12 (2026-12-28 ICT)

Pinned base main `441ac60b1c570c9b924a690a625d9344cf55545d`.
Integrated exact corrected agent heads, without overwriting their branches:

- B PR #19 `491bfc0018f3e7b2ef018fcb9547aa1f5c27c453`: compliant
  source onboarding candidate research and bounded series parser, corrected
  impossible/ambiguous sale windows (R3-B1/B2).
- A PR #20 `6166519139924f98e178470e7db1570fcb2fa1b3`: consented
  pause/resume, calendar downloads, ticket history and honest empty states;
  corrected exact sale proof gate for display/export (R3-A1).
- Lead PR #21 `decfc0520ebca93d4802dafd876a7777b1d3e33d`: exact
  source-proof binding at persistence/API, partial-run diagnostic and
  stale/legacy evidence suppression (R3-L1).
- Additional cross-layer test `tests/workspace/concert-release-integration.test.ts`:
  actual B collector with synthetic structured page -> Lead sync and SQLite
  migrations -> public catalog -> actual A's VI/EN ICS. Valid UTC proof
  exports exact date/link; impossible end and mismatched timestamp produce
  null and no export. No real provider or live inventory.

All changed path sets disjoint. Every inherited/agent tracked blob verified
against exact SHA before combined tests. No draft #18 role-provisioning code,
database migration, new dependency, secret changes, source enrollment,
cron activation or AI provider calls in this candidate.

## Local verification

- Focused corrected sale cases + persistence + UI contract + cross-layer
  test: 23/23 passed.
- Fresh combined lint, typecheck and production build passed.
- Full Node test globs: 142 tests, 137 passed, 0 failed, 5 intentional
  opt-in isolated Neon skips.
- Browser launcher in this execution environment lacks the actual Chromium
  binary (previous invocation failed to launch); exact combined GitHub
  Actions/browser result is the release gate, not individual PR results.

## Remaining before real automation

B's VNSO and Ticketbox access/reuse permission remains unverified; no
approved source yet. Production role must be separately authorized and
validated (#18); actual Neon login, source one-shot, schedule/cron secret
and Cloudflare scoped AI token/billing/smoke still gated. This candidate
can ship the safely disabled-by-default code foundation and user features
only after exact combined CI and the release decision. Never report a
fixture as a live concert or an in-app stored notice as external delivery.
