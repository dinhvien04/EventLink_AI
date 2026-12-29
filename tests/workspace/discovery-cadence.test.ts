import assert from "node:assert/strict";
import { test } from "node:test";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { runAutoDiscovery } from "../../src/server/auto-discovery/job.ts";
import { discoveryPlan, vietnamSchedule } from "../../src/server/auto-discovery/plan.ts";
import { createDiscoveryStore } from "../../src/server/db/discovery/store.ts";

const minute = (n: number) =>
  new Date(Date.parse("2026-12-31T06:00:00+07:00") + n * 60_000).toISOString();
const outage = {
  ready: () => true,
  async retrieve(): Promise<never> { throw new Error("fixture outage"); },
};

test("daily-only drain starves newer work and claim-time deaths appear in health", async t => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const daily = (d: number) =>
    runAutoDiscovery(createDiscoveryStore(db), outage, () => minute(1440 * d));
  assert.equal((await daily(0)).retry, 8);
  assert.equal((await daily(1)).retry, 9);
  const count = (day: string, status: string, attempts: number) =>
    db.sqlite.prepare(`SELECT count(*) AS n FROM workspace_event_discovery_jobs
      WHERE local_day=? AND status=? AND attempts=?`).get(day, status, attempts)?.n;
  assert.equal(count("2027-01-01", "pending", 0), 7);
  const third = await daily(2);
  assert.equal(count("2026-12-31", "dead", 2), 8);
  assert.equal(third.dead, 0);
  assert.equal(third.health?.dead, 8);
  assert.ok(third.warnings.includes("DISCOVERY_DEAD_LETTER"));
});

test("separate daily seed and minute drains retry eight jobs four times without starving tomorrow", async t => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const seed = (n: number) => {
    const now = minute(n);
    const { day } = vietnamSchedule(now);
    return createDiscoveryStore(db).seedDay(day, discoveryPlan(day), now);
  };
  // Only the harness separates these responsibilities. Reopen the adapter on each tick.
  const drain = (n: number, recovered = false) => runAutoDiscovery(
    { ...createDiscoveryStore(db), seedDay: async () => 0 },
    recovered ? { ready: () => true, retrieve: async () =>
      ({ observations: [], warnings: [], partial: false }) } : outage,
    () => minute(n),
  );
  assert.equal(await seed(0), 8);
  assert.equal(await seed(0), 0);
  for (let n = 0; n <= 8; n++) {
    const result = await drain(n);
    assert.equal(result.claimed, [0, 1, 3, 7].includes(n) ? 8 : 0);
    assert.equal(result.retry, [0, 1, 3].includes(n) ? 8 : 0);
    assert.equal(result.dead, n === 7 ? 8 : 0);
    assert.equal(result.health?.dead, n >= 7 ? 8 : 0);
    assert.equal(result.warnings.includes("DISCOVERY_DEAD_LETTER"), n >= 7);
  }
  assert.equal(await seed(1440), 8);
  const fresh = await drain(1440, true);
  assert.equal(fresh.complete, 8);
  assert.deepEqual({ ...fresh.health }, { pending: 0, dead: 8 });
  assert.equal((await drain(1441, true)).claimed, 0);
  const rows = db.sqlite.prepare(`SELECT status, attempts, count(*) AS n
    FROM workspace_event_discovery_jobs GROUP BY status, attempts ORDER BY status`).all();
  assert.deepEqual(rows.map(r => ({ ...r })), [
    { status: "dead", attempts: 4, n: 8 },
    { status: "done", attempts: 1, n: 8 },
  ]);
});
