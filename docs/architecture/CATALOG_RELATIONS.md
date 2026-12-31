# Programs, performances, venues and artists

[PR #83](https://github.com/dinhvien04/EventLink_AI/pull/83) builds on main 1230b88. Optional Neon migration 0011 depends on 0001, 0002, 0007 and 0009. The rollout flag is off by default. It requires no cron, provider access, new package, frontend change or discovery queue.

## Identity and ownership

- A program groups performances. Each session uses the original workspace_events.id for its performance. Times, title, category, evidence, ticket offers, observation history and watch targets still refer to that ID. A session here is unrelated to a visitor's workspace_sessions record.
- Backfill considers only reviewed imports whose observation still matches the current event revision. Every performance starts with a separate program. Grouping by title would collapse unrelated shows. To group confirmed performances, review the organizer's schedule, lock the affected rows in one transaction, check the current reviewed_revision and expected old program, then change program_id and review_ref together. Keep every event ID. Roll back on an unexpected row count. Retain the previous mapping in the approval record.
- Venue labels match exactly by country, city and venue, without accent folding or fuzzy matches. Treat the resulting groups as candidates for physical identity review. If two locations share the same label, give them separate IDs and assign sessions explicitly. An ambiguous existing match stops automatic assignment. Aliases stay separate until reviewed.
- Multiple performances can share one venue point. Publication requires a live grant per event, the exact venue and verification time, an unchanged schedule and a live point. The earlier of the two expiries wins. Existing 0009 records stay available for rollback. For migrated grants, withdrawal or amendment of that legacy approval suppresses the marker. New normalized grants require independent approval. No new session inherits permission by default.
- Mark a point revoked to suppress every linked performance, or revoke a single session grant. A trigger prevents edits to the coordinates, provenance or verification time and prevents extending or undoing a revocation in place. Replace a point only after recording the old approval and obtaining a new one. Retire dependent grants in the same reviewed transaction and explicitly reauthorize every permitted session.
- Artist credits are many-to-many, ordered and backed by a claim for that event. Backfill creates separate IDs for performers until identity is reconciled. The public API checks the exact name against currently visible evidence. Manual schedule rights alone cannot publish a lineup. Use stable curated IDs when confirming the same performer across shows. Existing artist subscriptions and their notification permissions remain untouched.
- A new import or revised schedule always remains accessible through ordinary catalog rules. The normalized projection is operator-managed. Re-run backfill for new approved imports. Reconcile a stale link manually before exposing it again, including a fresh review of artist evidence and point grants. Runtime has no relation write endpoint.

## Read contract

With EVENTLINK_CATALOG_RELATIONS_ENABLED=1, GET /api/catalog/events accepts optional programId, venueId and artistId filters. IDs use 1–160 letters, digits, underscores or hyphens. Combine filters by intersection, preserve them when following nextCursor. Duplicate keys or invalid IDs return 400. The existing limit, evidence, expiry and visibility checks still apply. A page may be sparse after the final evidence check. An empty page with a cursor may have a following page.

Each linked result has an optional session object with id, programId, venueId and artists. Each performer contains id and name. Use event.id for tickets, history and watch operations. The map still uses POST /api/catalog/map and the existing map and catalog gates. It reads only the new point view when the relations flag is on. Missing schema or grants must surface as 503. No fallback to unpublished or revoked coordinates. The unflagged API retains its original shape and rejects the new filters.

## Operator rollout

1. Use a separate, authorized test database. Verify current_database(), current_user, the endpoint and branch. Capture existing grants and baseline API IDs. Keep all flags unchanged until the schema and permissions are checked.
2. Apply [0011](../../migrations/neon/0011_catalog_relations.sql) as schema owner in one transaction. Run [backfill](../../ops/neon/catalog_relations_backfill.sql) once per serializable transaction. It uses transaction-local temporary tables. Rehearse a replay in a second transaction. Never split SQL at semicolons inside procedural bodies.
3. Run [verification](../../ops/neon/catalog_relations_verify.sql). Investigate every changed, missing or unexpected point and unlinked event before switching. Review same-name venues. Compare public API IDs separately because inactive records stay in the database.
4. Apply the [three view grants](../../ops/neon/catalog_relations_grants.sql) to the intended restricted role. Retain existing catalog read permissions. Verify runtime cannot read approval notes or write the new tables.
5. Enable only on an isolated Preview with the matching runtime URL. Compare pages by ID, check one venue and one program, confirm marker parity, and verify distinct price histories and watches for separate performances. Principal controls production approval, migration and release.
6. For rollback, check that legacy 0009 permissions still reflect every revocation first. Disable the map if in doubt. Remove EVENTLINK_CATALOG_RELATIONS_ENABLED and redeploy. Verify legacy GETs and POST. Keep all tables and original IDs. Do not drop data or broaden permissions.

## Rehearsal on 31 December 2026

An isolated Neon database used the seven checked-in release batches with 69 performances and two fixture points. Repeated backfill returned 69 links, 69 conservative programs, 45 distinct venue labels, 0 evidence-backed artist identities and 2 matching points. No new data or approval was inferred. Verification found no missing links or marker differences. Real handlers using a restricted test role returned 66 active unique IDs over four pages, HTTP 200 with two markers, and the expected intersection of program and venue. No production write or environment change.

Run the local fixtures with Node 24.

```sh
node --experimental-strip-types --test tests/workspace/catalog-relations.test.ts
```

[Postgres regression](../../tests/workspace/catalog-relations.postgres.sql) is for a disposable database named eventlink_catalog_test_* only. It requires an operator-provisioned relations_test_guard with marker isolated-relations-1230b88 and at least one live point fixture. It tests coordinate immutability, withdrawal, stale schedule suppression and rollback in a subtransaction. Never provision that guard on a live database.
