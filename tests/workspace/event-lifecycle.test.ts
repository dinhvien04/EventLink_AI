import assert from "node:assert/strict";
import { test } from "node:test";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture, T0, tick } from "./fixtures.ts";
import { catalogEventStatements, getCatalogEvent } from "../../src/server/db/catalog.ts";
import { queryCatalog } from "../../src/server/db/catalog-search.ts";
import { listConcerts } from "../../src/server/db/concerts/catalog.ts";
import { filterDiscovery, defaultDiscoveryFilters } from "../../src/lib/discovery.ts";

test("discovery excludes ended events before pagination, even with explicit dates; history is retained", async t => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const now = tick(24);
  const fixture = (id: string, startsAt: string | null, endsAt: string | null) => {
    const event = eventFixture({id});
    Object.assign(event, {category: "concert", startsAt, endsAt, offers: []});
    event.evidence = [{id: id+"-identity", url: event.officialUrl!, title: "Fixture", sourceType: "official_organizer", retrievedAt: T0, claim: "event_identity", excerpt: "name="+event.title, limitations: "Synthetic test only"}];
    return event;
  };
  const events = [
    fixture("ended", tick(22), now),
    fixture("ongoing", tick(10), tick(25)),
    fixture("unknown-end-today", tick(23), null),
    fixture("unknown-end-yesterday", tick(1), null),
    fixture("upcoming", tick(30), tick(31)),
    fixture("undated", null, null),
  ];
  for (const event of events) await db.batch(catalogEventStatements(event, T0));
  const expected = ["ongoing", "undated", "unknown-end-today", "upcoming"].sort();
  const dated = expected.filter(id => id !== "undated");
  const ids = (rows: {id: string}[]) => rows.map(e => e.id).sort();
  const concerts = (query="", at=now) => listConcerts(db, new Request("https://example.org/api/concerts?limit=12"+query), at);
  assert.deepEqual(ids((await queryCatalog(db, {locale:"vi"}, now)).events), expected);
  assert.deepEqual(ids((await queryCatalog(db, {locale:"vi",dateFrom:"2026-12-28",dateTo:"2026-12-29"}, now)).events), dated);
  assert.deepEqual(ids((await concerts()).items.map(x=>x.event)), expected);
  assert.deepEqual(ids((await concerts("&from=2026-12-28&to=2026-12-29")).items.map(x=>x.event)), dated);
  assert.equal((await queryCatalog(db, {locale:"vi"}, now, {limit:1})).events[0].id, "ongoing");
  assert.deepEqual(ids(filterDiscovery(events,e=>e,defaultDiscoveryFilters,Date.parse(now))), expected);
  assert.ok(await getCatalogEvent(db,"ended",now), "historical detail remains accessible");
  assert.ok(!(await concerts("",tick(25))).items.some(x=>x.event.id==="ongoing"));
  const midnight = "2026-12-29T17:00:00.000Z";
  assert.deepEqual(ids((await queryCatalog(db,{locale:"vi"},midnight)).events),["undated"]);
  assert.deepEqual(ids(filterDiscovery(events,e=>e,defaultDiscoveryFilters,Date.parse(midnight))),["undated"]);
});

test("live web discovery omits a known ended concert, including its unverified search lead", async () => {
  const {EventService} = await import("../../src/server/events/service.ts");
  const {configuredTrust} = await import("../../src/server/events/extraction.ts");
  const {FIXTURE_NOW, FIXTURE_TIME, fixtureEvent, fixturePage} = await import("../events/fixtures.ts");
  const hits = ["ended", "upcoming"].map(kind => ({
    url: "https://organizer.fixture.example.org/"+kind, title: "Synthetic concert "+kind,
    snippet: "Synthetic concert in Hanoi", provider: "tavily" as const, retrievedAt: FIXTURE_TIME
  }));
  const service = new EventService({
    now: ()=>FIXTURE_NOW, trust: configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org"}),
    providers: [{name:"tavily", async search(){return hits;}}],
    reader: async (url,budget) => {
      budget.useRead();
      const ended = url === hits[0].url;
      return fixturePage(fixtureEvent({"@type":"MusicEvent", name: ended?"Synthetic ended concert":"Synthetic upcoming concert",
        ...(ended?{startDate:"2026-12-27T18:00:00+07:00",endDate:FIXTURE_TIME}:{})}), url);
    }
  });
  const result = await service.searchEvents({locale:"vi",keyword:"concerts",city:"Hà Nội"});
  assert.deepEqual(result.events.map(e=>e.title),["Synthetic upcoming concert"]);
  assert.ok(!result.discoveryLeads?.some(lead=>lead.url===hits[0].url));
});
