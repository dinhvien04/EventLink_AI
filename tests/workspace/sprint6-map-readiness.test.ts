import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { POST } from "../../src/app/api/catalog/map/route.ts";
import { configureWorkspaceDb } from "../../src/server/db/client.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";

const origin = "https://local.example";
const readMap = () => POST(new Request(origin + "/api/catalog/map", {
  method: "POST",
  headers: { origin, "Content-Type": "application/json" },
  body: JSON.stringify({ bbox: [101, 6, 118, 24], limit: 20 }),
}));

test("S6 map: disabled, unconfigured and missing schema fail closed; empty 0009 returns 200 without 0010", async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { NODE_ENV: "test", EVENTLINK_CATALOG_DB_FIRST_ENABLED: "1", WORKSPACE_DB_PROVIDER: "neon" };
  const unavailable = async () => {
    const response = await readMap();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);
    const json = await response.json();
    assert.equal(json.ok, false);
    assert.doesNotMatch(JSON.stringify(json), /workspace_|DATABASE_URL|sqlite|postgres|SELECT |stack/i);
  };
  await unavailable(); // Map off.
  process.env.EVENTLINK_CATALOG_MAP_ENABLED = "1";
  await unavailable(); // No database connection configured. Never use a developer's env.
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  configureWorkspaceDb(db);
  const calls = t.mock.method(db, "query");
  await unavailable(); // No location table.
  assert.ok(calls.mock.callCount() > 0);
  db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql", "utf8"));
  const empty = await readMap();
  assert.equal(empty.status, 200);
  assert.equal(empty.headers.get("cache-control"), "no-store");
  assert.equal(empty.headers.get("set-cookie"), null);
  const { data } = await empty.json();
  assert.deepEqual(data.events, []);
  assert.equal(data.nextCursor, null);
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM workspace_catalog_locations").get()?.n, 0);
});
