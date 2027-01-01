import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { createAutoDiscoveryCron } from "../../src/server/auto-discovery/job.ts";
import { createDiscoveryStore } from "../../src/server/db/discovery/store.ts";
import { createAutoRetriever } from "../../src/server/auto-discovery/retrieve.ts";
import { discoveryPlan } from "../../src/server/auto-discovery/plan.ts";
import {
  fixtureEvent,
  fixturePage,
  official,
  FIXTURE_TIME as now,
} from "../events/fixtures.ts";
import { catalogEventStatements } from "../../src/server/db/catalog.ts";
const url = official + "/detail",
  day = "2026-12-28",
  expiresAt = "2027-03-01T00:00:00.000Z";
const env = {
  EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: new URL(url).hostname,
  EVENTLINK_VN_DISCOVERY_ENABLED: "1",
  CRON_SECRET: "fixture".repeat(6),
  EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS: JSON.stringify([
    {
      provider: "tavily",
      permissionRef: "fixture",
      scope: "scheduled_search",
      expiresAt,
    },
  ]),
  EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS: JSON.stringify([
    {
      origin: new URL(url).origin,
      pathPrefix: "/event/",
      allowQuery: false,
      permissionRef: "fixture",
      scope: "scheduled_read_store_display",
      expiresAt,
    },
  ]),
};
const providers = [
  {
    name: "tavily" as const,
    async search() {
      return [
        {
          url,
          title: "fixture",
          snippet: "",
          provider: "tavily" as const,
          retrievedAt: now,
        },
      ];
    },
  },
];
function retrieval(db: SqliteWorkspace, eventStatus?: string | string[]) {
  return createAutoRetriever(db, env, () => now, {
    providers,
    reader: async () => fixturePage(fixtureEvent({ eventStatus }), url, now),
  });
}
const migration = readFileSync(
  "migrations/neon/0010_discovery_review.sql",
  "utf8",
);
import { runAutoDiscovery } from "../../src/server/auto-discovery/job.ts";
import { refreshTarget } from "../../src/server/auto-discovery/refresh.ts";
const enabled = { ...env, EVENTLINK_DISCOVERY_RECHECK_ENABLED: "1" };
const request = () =>
  new Request("https://fixture.invalid/cron", {
    headers: { authorization: "Bearer " + env.CRON_SECRET },
  });
const tasks = discoveryPlan(day);
test("dry run authenticates before planning and opens no DB or provider", async () => {
  const cron = createAutoDiscoveryCron({
    db: () => assert.fail(),
    env: () => ({ ...enabled, EVENTLINK_DISCOVERY_DRY_RUN: "1" }),
    clock: () => now,
  });
  assert.equal(
    (await cron(new Request("https://fixture.invalid/cron"))).status,
    401,
  );
  const res = await cron(request());
  assert.equal(res.status, 200);
  assert.match(await res.text(), /"writes":0,"requests":0/);
});
test("two daily invocations recheck a stale approved detail once and stage cancellation without publication", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  db.sqlite.exec(migration);
  const prior = (await retrieval(db).retrieve(tasks[0])).observations[0].event;
  await db.batch(catalogEventStatements(prior, "2026-12-25T02:00:00.000Z"));
  let reads = 0;
  const worker = createAutoRetriever(db, enabled, () => now, {
    providers: [
      {
        name: "tavily",
        async search() {
          return [];
        },
      },
    ],
    reader: async (u) => {
      reads++;
      assert.equal(u, url);
      return fixturePage(
        fixtureEvent({ eventStatus: "EventCancelled" }),
        url,
        now,
      );
    },
  });
  const store = createDiscoveryStore(db, enabled, { reviewOnly: true });
  const first = await runAutoDiscovery(store, worker, () => now);
  assert.equal(first.metrics.rechecked, 1, JSON.stringify(first));
  assert.equal(first.complete, 8);
  assert.equal((await runAutoDiscovery(store, worker, () => now)).claimed, 0);
  assert.equal(reads, 1);
  assert.equal(
    db.sqlite
      .prepare(
        "SELECT count(*) n FROM workspace_discovery_review WHERE decision='PENDING'",
      )
      .get()?.n,
    1,
  );
  assert.equal(
    db.sqlite.prepare("SELECT id FROM workspace_events").get()?.id,
    prior.id,
  );
});
test("aborting during a lease does not commit or exhaust retries", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const stop = new AbortController();
  const report = await runAutoDiscovery(
    createDiscoveryStore(db, env, { reviewOnly: true }),
    {
      ready: () => true,
      async retrieve() {
        stop.abort();
        return { observations: [], warnings: [], partial: false };
      },
    },
    () => now,
    stop.signal,
  );
  assert.equal(report.complete, 0);
  assert.ok(report.retry > 0);
  assert.equal(report.dead, 0);
  assert.ok(report.warnings.includes("DISCOVERY_STOPPED"));
});
test("rotation does not assign a detail to two shards and alternates local category searches", () => {
  const urls = Array.from({ length: 5 }, (_, i) => url + i);
  assert.equal(
    new Set(tasks.map((t) => refreshTarget(t, urls)).filter(Boolean)).size,
    5,
  );
  for (const key of ["city-concert", "city-events"]) {
    const plan = Array.from(
      { length: 14 },
      (_, i) =>
        discoveryPlan(
          new Date(Date.parse(now) + 86400000 * i).toISOString().slice(0, 10),
        ).find((t) => t.key === key)?.query.query,
    ).join(" ");
    for (const place of [
      "Hội An",
      "Phan Thiết",
      "Quy Nhơn",
      "Nha Trang",
      "Đà Lạt",
      "Buôn Ma Thuột",
    ])
      assert.ok(plan.includes(place));
  }
});

test("unchanged scheduled detail is a no-op, resuming a paused performance needs review", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  db.sqlite.exec(migration);
  const store = createDiscoveryStore(db, enabled, { reviewOnly: true });
  const proposed = await retrieval(db, "EventScheduled").retrieve(tasks[0]);
  const event = proposed.observations[0].event;
  await db.batch(catalogEventStatements(event, now));
  await store.seedDay(day, tasks.slice(0, 2), now);
  const review = async () => {
    const job = await store.claimDue(
      now,
      new Date(Date.parse(now) + 120000).toISOString(),
      4,
    );
    assert.ok(job);
    assert.equal(await store.commit(job, proposed, now), true);
    return db.sqlite
      .prepare("SELECT reason FROM workspace_discovery_review")
      .all()
      .map((r) => r.reason);
  };
  assert.deepEqual(await review(), []);
  const paused = {
    ...event.evidence.find((e) => e.claim === "event_identity")!,
    id: "paused",
    claim: "event_lifecycle",
    excerpt: "eventStatus=EventPostponed",
  };
  await db.batch(
    catalogEventStatements(
      { ...event, evidence: [...event.evidence, paused] },
      now,
    ),
  );
  assert.deepEqual(await review(), ["CHANGE"]);
});
