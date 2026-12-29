# Principal integration — 2026-12-29

Base: main `94550eccc4db506c7d2a3af59301b74240125f7c`.

## Consolidation
- #34 (`7db59b8d`) includes #33 (`df8f5920`); do not apply #33 twice.
- #35 (`9017abd1`) preserves the isolated, noindex /concerts/preview, original three credited Pexels-derived **silent** media blobs and poster. No redesign of the functional Discover/Concert Hub in this merge.
- #36 (`b879cabf`) preserves HTTP/regression coverage. The two future Discover-video checks were reassigned to the actual isolated preview (320px, autoplay refusal); the existing five FE playback/fallback tests are mandatory. All five functional Discover tests remain.
- #37 (`4a9b316f`) is an offline review manifest, validator, and tests, not a source grant or runtime seed.

## Fixes
QA-01 reproduced as a failing strict test on the base. Shared current-trust catalog projection strips revoked evidence and explicit booking links, conservatively masks unsupported price/status/accessibility, and is used by public detail, general/concert catalog, history and planner reads. New watch creation and verification of revoked persisted sources fail closed. Legacy watch/notification projections suppress observations supported by revoked evidence. Stored facts remain available internally. Test fixtures use an explicitly approved synthetic hostname, never production. Regression enabled unconditionally; new planner/watch revocation test covers current authority with raw audit data preserved.

## Release gates
Source display/collection rights are still not granted merely by a host being trusted. Exact ongoing source grants/expiry and smart notification historical revocation must be addressed before activating any production import/crawl. Validate public catalog read throttling and edge security headers separately (QA-02/03). Provider entitlement, reviewed source rights, isolated Neon migration/role and source import authorization remain distinct owner approvals. This change does not authorize production migrations, data import, cron, env/flags, or deployment operations. The previous guarded activation runbook remains authoritative.
