import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { defaults, type Preferences } from "../../src/lib/preferences.ts";
import { recommend, selectPicks } from "../../src/lib/recommendations.ts";
import {
  importReviewedCatalog,
  type ReviewedCatalogItem,
} from "../../src/server/db/catalog-import.ts";
import {
  catalogQueryParams,
  queryCatalog,
} from "../../src/server/db/catalog-search.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";

// Reviewed release data at a fixed date. No production writes, network or ticket assertions.
test("Hanoi fallback returns four reviewed schedules from SQLite, then none after expiry", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const at = "2026-12-30T08:00:00.000Z";
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(at) });
  const file = new URL(
    "../../docs/data/research/nationwide-research-2026-12-29/release/catalog-batch-01.json",
    import.meta.url,
  );
  const batch = JSON.parse(readFileSync(file, "utf8")) as {
    items: ReviewedCatalogItem[];
  };
  const items = batch.items.filter(
    ({ event }) => event.city === "Hà Nội" && event.category === "concert",
  );
  const reviewRef =
    "https://github.com/dinhvien04/EventLink_AI/commit/f9e3580a385d9f0a074b787d6348f0e400d7e460";
  for (const item of items) {
    await db.query({
      sql: "INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",
      params: [item.sourceId, item.event.officialUrl!, at],
    });
  }
  await importReviewedCatalog(
    db,
    { version: 1, items, reviewRef },
    reviewRef,
    at,
  );
  t.mock.method(globalThis, "fetch", async (path: string) => {
    if (path === "/api/assistant") return new Response(null, { status: 503 });
    const url = new URL(path, "https://example.test");
    assert.equal(url.pathname, "/api/catalog/events");
    const { search, limit, cursor } = catalogQueryParams(url);
    const data = await queryCatalog(db, search, at, { limit, cursor });
    return Response.json({ ok: true, data });
  });
  const prefs: Preferences = {
    ...defaults,
    city: "Hanoi",
    categories: ["concert"],
    time: "week",
  };
  const result = await recommend(prefs, "en", new AbortController().signal);
  assert.equal(result.aiFailed, true);
  const picks = selectPicks(
    result.items,
    prefs,
    result.query,
    result.receivedAt,
  );
  assert.equal(picks.length, 4);
  assert.ok(
    picks.every(
      (p) =>
        p.persisted &&
        p.origin === "catalog" &&
        p.source.url === p.event.officialUrl &&
        !p.offer,
    ),
  );
  assert.equal(
    selectPicks(
      result.items,
      prefs,
      result.query,
      Date.parse("2027-01-03T00:00:00Z"),
    ).length,
    0,
  );
});
