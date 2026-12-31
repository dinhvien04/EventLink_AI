import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Event } from "../../src/contracts/eventlink.ts";
import { defaults, mapRows, mergeSchedules } from "../../src/lib/event-map.ts";
import { catalogEventStatements } from "../../src/server/db/catalog.ts";
import { mapParams } from "../../src/server/db/catalog-map.ts";
import { queryCatalog } from "../../src/server/db/catalog-search.ts";
import { sql } from "../../src/server/db/client.ts";
import { canonicalUrl } from "../../src/server/search/url.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";

// Rehearse reviewed venue facts with the published schedules in memory only.
// Nothing here grants publication permission or writes to a configured database.
const read = (path: string) =>
  JSON.parse(readFileSync("docs/" + path + ".json", "utf8"));
const at = "2026-12-31T06:00:00.000Z";
const catalog = new Map<string, Event>();
for (let i = 1; i <= 7; i++) {
  const folder =
    i <= 3 ? "data/research/nationwide-research-2026-12-29" : "data/research/nationwide-research-round2";
  for (const { event } of read(folder + "/release/catalog-batch-0" + i).items)
    catalog.set(event.id, event);
}
const points = [
  ...read("data/sprint6/venues-verified"),
  ...read("data/sprint6/venues-osm"),
];
const pending = read("data/sprint6/venues-pending");

test("Sprint 6 snapshot partitions exactly 66 release IDs, with no coordinates on unresolved venues", () => {
  const seen = new Set<string>();
  for (const row of [...points, ...pending]) {
    assert.equal(seen.has(row.eventId), false);
    seen.add(row.eventId);
    const event = catalog.get(row.eventId);
    assert.ok(event);
    assert.equal(row.city, event.city);
    assert.equal(row.venue, event.venue);
  }
  assert.equal(seen.size, 66);
  for (const row of pending) {
    assert.equal(row.status, "PENDING");
    assert.ok(row.reason);
    assert.ok(
      !Object.keys(row).some((k) => /latitud|longitud|location/i.test(k)),
    );
  }
  for (const p of points) {
    assert.equal(p.status, "PENDING_REVIEW");
    assert.ok(
      p.address && p.method && p.permissionRef && p.permissionRef.length <= 160,
    );
    assert.ok(["HIGH", "MEDIUM"].includes(p.confidence));
    for (const url of [p.sourceUrl, p.policyUrl, p.addressUrl]) {
      assert.equal(canonicalUrl(url), url);
      assert.equal(new URL(url).protocol, "https:");
    }
    assert.equal(new URL(p.sourceUrl).hostname, new URL(p.policyUrl).hostname);
    assert.ok(
      Number.isInteger(p.latitudeE6) && Number.isInteger(p.longitudeE6),
    );
    assert.ok(
      Date.parse(p.verifiedAt) <= Date.parse(at) &&
        Date.parse(at) < Date.parse(p.expiresAt),
    );
    const event = catalog.get(p.eventId)!;
    const nextMidnight =
      Math.floor((Date.parse(event.startsAt!) + 7 * 3600000) / 86400000 + 1) *
        86400000 -
      7 * 3600000;
    assert.equal(
      Date.parse(p.expiresAt),
      event.endsAt ? Date.parse(event.endsAt) : nextMidnight,
    );
  }
});

test("SQLite rehearsal projects only venue matches to the map and expires them independently", async (t) => {
  const db = new SqliteWorkspace();
  const env = process.env;
  process.env = { NODE_ENV: "test" };
  t.after(() => {
    process.env = env;
    db.close();
  });
  db.sqlite.exec(
    readFileSync("migrations/neon/0009_catalog_locations.sql", "utf8"),
  );
  const schedules: Event[] = [];
  for (const p of points) {
    const event = catalog.get(p.eventId)!;
    schedules.push(event);
    await db.batch(
      catalogEventStatements(event, event.evidence[0].retrievedAt),
    );
    await db.query(
      sql(
        "INSERT INTO workspace_catalog_locations VALUES(?,?,?,?,?,?,?,?,?)",
        p.eventId,
        p.venue,
        p.city,
        p.latitudeE6,
        p.longitudeE6,
        p.sourceUrl,
        p.permissionRef,
        p.verifiedAt,
        p.expiresAt,
      ),
    );
  }
  const { search, map, limit } = mapParams({
    bbox: [101, 6, 118, 24],
    limit: 20,
  });
  const readAt = async (now: string) => {
    const { events } = await queryCatalog(db, search, now, { map, limit });
    return mapRows(
      mergeSchedules(schedules, events),
      defaults,
      Date.parse(now),
    ).filter((r) => r.point);
  };
  const rows = await readAt(at);
  assert.equal(rows.length, points.length);
  for (const p of points) {
    const pin = rows.find((r) => r.event.id === p.eventId)?.point;
    assert.ok(pin);
    assert.equal(pin.latitude, p.latitudeE6 / 1e6);
    assert.equal(pin.longitude, p.longitudeE6 / 1e6);
    assert.equal(pin.sourceUrl, p.sourceUrl);
  }
  await db.query(
    sql(
      "UPDATE workspace_events SET venue='TEST MOVED' WHERE id=?",
      points[0].eventId,
    ),
  );
  assert.equal((await readAt(at)).length, points.length - 1);
  assert.equal((await readAt("2027-01-03T00:00:00.000Z")).length, 7);
  assert.equal((await readAt("2027-02-06T17:00:00.000Z")).length, 0);
});
