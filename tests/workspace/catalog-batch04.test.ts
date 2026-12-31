import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { importReviewedCatalog, type ReviewedCatalogItem } from "../../src/server/db/catalog-import.ts";
import { queryCatalog } from "../../src/server/db/catalog-search.ts";
import { reviewedScheduleUrls, reviewedSecondaryScheduleUrls } from "../../src/server/events/reviewed-schedule-urls.ts";
import { canonicalUrl } from "../../src/server/search/url.ts";

const root = new URL("../../docs/data/research/nationwide-research-2026-12-29/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, root), "utf8");
const batch = (file: string) => JSON.parse(read(file)) as { version: 1; items: ReviewedCatalogItem[] };
const pending = batch("pending/batch-04/catalog-batch-04.json");
const sources: Record<string, string> = JSON.parse(read("pending/batch-04/sources.json"));
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");

test("batch 04 has distinct occurrences across 01–04, exact schedule evidence and no offers", () => {
  const earlier = ["01", "02", "03"].flatMap(n => batch(`release/catalog-batch-${n}.json`).items);
  assert.equal(earlier.length, 29);
  assert.equal(pending.version, 1);
  assert.equal(pending.items.length, 7);
  const all = [...earlier, ...pending.items];
  for (const keys of [
    all.map(i => i.event.id),
    all.map(i => i.sourceId + "|" + i.occurrenceKey),
    all.map(i => [i.event.startsAt, ...[i.event.title, i.event.city, i.event.venue].map(s => fold(s ?? ""))].join("|")),
    all.flatMap(i => i.event.evidence.map(e => e.id)),
  ]) assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(new Set(pending.items.map(i => i.sourceId)), new Set(Object.keys(sources)));
  for (const { sourceId, event: e, observedAt } of pending.items) {
    const url = sources[sourceId];
    assert.equal(canonicalUrl(url), url);
    assert.equal(e.officialUrl, url);
    assert.equal(e.country, "VN");
    assert.equal(e.timezone, "Asia/Ho_Chi_Minh");
    assert.ok(e.startsAt && Date.parse(e.startsAt) >= Date.parse("2027-01-04T00:00:00+07:00"));
    assert.ok(e.endsAt === null || Date.parse(e.endsAt) > Date.parse(e.startsAt));
    assert.deepEqual(e.offers, []);
    assert.equal(e.accessibility.status, "unknown");
    assert.equal(e.evidence.length, 1);
    const proof = e.evidence[0];
    assert.equal(proof.url, url);
    assert.equal(proof.sourceType, sourceId.endsWith("-press") ? "secondary" : "official_organizer");
    assert.equal(proof.claim, "event_identity");
    assert.equal(proof.retrievedAt, observedAt);
    assert.ok(proof.excerpt?.includes("startsAt=" + e.startsAt));
  }
});

test("local schedule fixture replays without duplicates, keeps secondary blocked and expires in ICT", async t => {
  const db = new SqliteWorkspace();
  const old = process.env.EVENTLINK_MANUAL_CATALOG_URLS;
  t.after(() => {
    db.close();
    if (old === undefined) delete process.env.EVENTLINK_MANUAL_CATALOG_URLS;
    else process.env.EVENTLINK_MANUAL_CATALOG_URLS = old;
  });
  const now = "2026-12-29T16:00:00.000Z";
  const ref = "https://github.com/dinhvien04/EventLink_AI/commit/" + "b".repeat(40);
  const official = pending.items.filter(i => i.event.evidence[0].sourceType === "official_organizer");
  const press = pending.items.filter(i => i.event.evidence[0].sourceType === "secondary");
  assert.equal(official.length, 6);
  assert.equal(press.length, 1);
  process.env.EVENTLINK_MANUAL_CATALOG_URLS = JSON.stringify([...new Set(official.map(i => sources[i.sourceId]))]);
  for (const [id, url] of Object.entries(sources)) {
    await db.query({ sql: "INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",
      params: [id, url, now] });
  }
  const run = (items: ReviewedCatalogItem[]) =>
    importReviewedCatalog(db, { version: 1, reviewRef: ref, items }, ref, now);
  await assert.rejects(run(press), /Reviewed source/);
  for (const status of ["imported", "replayed"]) {
    assert.deepEqual((await run(official)).map(r => r.status), Array(6).fill(status));
  }
  const count = async (at: string) => (await queryCatalog(db, { locale: "vi" }, at)).events.length;
  assert.equal(await count("2027-01-08T14:09:59.000Z"), 6);
  assert.equal(await count("2027-01-08T14:10:00.000Z"), 5);
  assert.equal(await count("2027-03-27T16:59:59.000Z"), 1);
  assert.equal(await count("2027-03-27T17:00:00.000Z"), 0);
});

test("health query uses exactly the checked-in schedule URLs and proof types", () => {
  const sql = readFileSync(new URL("../../ops/neon/catalog_health.sql", import.meta.url), "utf8");
  const pairs = [...sql.matchAll(/\('(https:[^']+)', '(secondary|official_organizer)'\)/g)];
  assert.deepEqual(pairs.map(m => m[1]).sort(), [...reviewedScheduleUrls].sort());
  assert.deepEqual(pairs.filter(m => m[2] === "secondary").map(m => m[1]).sort(),
    [...reviewedSecondaryScheduleUrls].sort());
});
