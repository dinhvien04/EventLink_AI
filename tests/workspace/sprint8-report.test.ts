import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { health } from "../../scripts/sprint8-report.ts";
import { loadRelease } from "../../scripts/dry-run-catalog.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { catalogEventStatements } from "../../src/server/db/catalog.ts";
import { eventFixture, T0, tick } from "./fixtures.ts";
import { sql } from "../../src/server/db/client.ts";
test("offline release projection matches the reviewed schedules across pages and does not assume venue permissions", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const now = "2027-01-01T00:00:00.000Z";
  assert.equal(await loadRelease(db, now), 69);
  const result = await health(db, now);
  assert.equal(result.visible, 49);
  assert.equal(result.concerts, 8);
  assert.equal(result.concertsWithPrice, 0);
  assert.equal(result.mappedVenues, 0);
  assert.equal(result.truncated, false);
  assert.equal((await health(db, now, 1)).truncated, true);
});
test("synthetic ledger report is read-only, expiry-aware, separates refused quota and redacts source URLs", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  db.sqlite.exec(
    readFileSync("migrations/neon/0009_catalog_locations.sql", "utf8"),
  );
  const event = eventFixture();
  event.category = "concert";
  event.evidence.push({
    ...event.evidence[0],
    id: "identity",
    claim: "event_identity",
  });
  await db.batch([
    ...catalogEventStatements(event, T0),
    sql(
      "INSERT INTO workspace_quota(bucket,period,used) VALUES ('retrieval:provider-month:refused:tavily','2026-12-01',1),('retrieval:provider-month','2026-12-01',50),('retrieval:provider-month:lane:automatic','2026-12-01',30)",
    ),
    sql(
      "INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at,failures) VALUES('fixture','https://fixture.invalid/private','event',1,?,2)",
      T0,
    ),
  ]);
  const changes = () =>
    db.sqlite.prepare("SELECT total_changes() as n").get()?.n;
  const before = changes();
  const current = await health(db, T0);
  assert.equal(current.concertsWithPrice, 1);
  assert.equal(current.sources.failing, 1);
  assert.deepEqual(current.remainingLedger, {
    month: "2026-12-01",
    total: 2950,
    tavily: 0,
    exa: 2000,
    automatic: 570,
    interactive: 2380,
  });
  assert.doesNotMatch(JSON.stringify(current), /fixture|https:|private/);
  assert.equal((await health(db, tick(7))).concertsWithPrice, 0);
  assert.equal((await health(db, tick(50))).visible, 0);
  assert.equal(changes(), before);
});
