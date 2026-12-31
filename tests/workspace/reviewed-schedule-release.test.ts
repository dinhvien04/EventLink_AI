import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {test} from "node:test";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {importReviewedCatalog} from "../../src/server/db/catalog-import.ts";
import {queryCatalog} from "../../src/server/db/catalog-search.ts";
import {listConcerts} from "../../src/server/db/concerts/catalog.ts";
import {configuredTrust} from "../../src/server/events/extraction.ts";
import {manualCatalogTrust} from "../../src/server/events/manual-catalog-trust.ts";
import {reviewedScheduleUrls,reviewedSecondaryScheduleUrls} from "../../src/server/events/reviewed-schedule-urls.ts";
import type {ReviewedCatalogItem} from "../../src/server/db/catalog-import.ts";
import {getCatalogEvent,requireWatchableCatalogEvent} from "../../src/server/db/catalog.ts";
const dir=new URL("../../docs/data/research/nationwide-research-2026-12-29/release/",import.meta.url);
test("reviewed public schedules import without duplication, are searchable and expire; no live source trust",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const old=process.env.EVENTLINK_MANUAL_CATALOG_URLS;
 const oldHosts=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 delete process.env.EVENTLINK_MANUAL_CATALOG_URLS;process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="";
 t.after(()=>{if(old===undefined)delete process.env.EVENTLINK_MANUAL_CATALOG_URLS;else process.env.EVENTLINK_MANUAL_CATALOG_URLS=old;if(oldHosts===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=oldHosts;});
 const sources=JSON.parse(readFileSync(new URL("sources.json",dir),"utf8")) as Record<string,string>;
 const batches=readdirSync(dir).filter(x=>/^catalog-batch-.*\.json$/.test(x)).sort().map(f=>JSON.parse(readFileSync(new URL(f,dir),"utf8")) as {version:1;items:ReviewedCatalogItem[]});
 const items=batches.flatMap(b=>b.items);
 const now="2026-12-29T16:00:00.000Z";
 const ref="https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40);
 assert.equal(new Set(items.map(i=>i.event.id)).size,items.length);
 assert.equal(new Set(items.map(i=>i.sourceId+"|"+i.occurrenceKey)).size,items.length);
 const more = JSON.parse(readFileSync(new URL("../../nationwide-research-round2/release/sources.json",dir),"utf8")) as Record<string,string>;
 assert.deepEqual([...reviewedScheduleUrls].sort(),Object.values({...sources,...more}).sort());
 for(const [id,url] of Object.entries(sources)){
   assert.equal(configuredTrust().sourceType(url),"unknown");
   assert.equal(manualCatalogTrust().sourceType(url),reviewedSecondaryScheduleUrls.some(u=>u===url)?"unknown":"official_organizer");
   assert.equal(manualCatalogTrust().sourceType(new URL("/unreviewed-event",url).href),"unknown");
   await db.query({sql:"INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",params:[id,url,now]});
 }
 const unsupported=structuredClone(items[0]);
 unsupported.event.accessibility={status:"verified",details:"Accessible",evidenceIds:[]};
 await assert.rejects(importReviewedCatalog(db,{version:1,reviewRef:ref,items:[unsupported]},ref,now),/Reviewed source/);
 for(const batch of batches){
   assert.ok((await importReviewedCatalog(db,{...batch,reviewRef:ref},ref,now)).every(x=>x.status==="imported"));
   assert.ok((await importReviewedCatalog(db,{...batch,reviewRef:ref},ref,now)).every(x=>x.status==="replayed"));
 }
 const res=await queryCatalog(db,{locale:"vi" as const,keyword:"concerts",city:"Hà Nội"},now);
 assert.equal(res.events.length,4);
 assert.ok(res.events.every(e=>e.officialUrl&&e.offers.length===0&&e.accessibility.status==="unknown"));
 const all=await queryCatalog(db,{locale:"vi"},now,{limit:20});
 const rest=await queryCatalog(db,{locale:"vi"},now,{limit:20,cursor:all.nextCursor!});
 assert.equal(all.events.length+rest.events.length,items.length);
 const concerts=await listConcerts(db,new Request("https://example.org/api/concerts?limit=40"),now);
 assert.equal(concerts.items.length,items.filter(i=>i.event.category==="concert").length);
 assert.ok(concerts.items.every(i=>i.event.offers.length===0&&i.artistNames.length===0));
 const secondary=items.filter(i=>i.event.evidence.some(e=>e.sourceType==="secondary"));
 assert.equal(secondary.length,6);
 for(const candidate of secondary){
   const found=[...all.events,...rest.events].find(e=>e.id===candidate.event.id);
   assert.ok(found);assert.equal(found.officialUrl,null);
   assert.equal(found.evidence[0].sourceType,"secondary");
   assert.equal(found.evidence[0].url,candidate.event.officialUrl);
   assert.equal(found.offers.length,0);
   assert.equal((await queryCatalog(db,{locale:"vi",city:candidate.event.city!},now)).events.some(e=>e.id===found.id),true);
 }
 assert.equal((await queryCatalog(db,{locale:"vi",city:"Đồng Nai",keyword:"concerts"},now)).events.length,1);
 assert.equal((await queryCatalog(db,{locale:"vi",city:"Cần Thơ",keyword:"concerts"},now)).events.length,1);
 assert.equal((await queryCatalog(db,{locale:"vi",city:"Đồng Nai"}, "2026-12-31T17:14:59.000Z")).events.length,1);
 assert.equal((await queryCatalog(db,{locale:"vi",city:"Đồng Nai"}, "2026-12-31T17:15:00.000Z")).events.length,0);
 await assert.rejects(requireWatchableCatalogEvent(db,secondary[0].event.id,now),/No reviewed official event source/);
 assert.equal(manualCatalogTrust(process.env,{sourceType:()=>"official_organizer"}).sourceType(secondary[0].event.officialUrl!),"unknown");
 const falseAuthority=structuredClone(secondary[0]);falseAuthority.event.evidence[0].sourceType="official_organizer";
 await assert.rejects(importReviewedCatalog(db,{version:1,reviewRef:ref,items:[falseAuthority]},ref,now),/Reviewed source/);
 const falseClaim=structuredClone(secondary[0]);falseClaim.event.evidence[0].claim="ticket_status";
 await assert.rejects(importReviewedCatalog(db,{version:1,reviewRef:ref,items:[falseClaim]},ref,now),/Reviewed source/);
 const expired="2027-01-04T00:00:00.000Z";
 assert.equal((await queryCatalog(db,{locale:"vi"},expired)).events.length,0);
 assert.equal((await listConcerts(db,new Request("https://example.org/api/concerts"),expired)).items.length,0);
 assert.ok(await getCatalogEvent(db,items[0].event.id,expired));
 process.env.EVENTLINK_MANUAL_CATALOG_URLS="[]";
 assert.equal((await queryCatalog(db,{locale:"vi"},now)).events.length,0);
 assert.equal((await listConcerts(db,new Request("https://example.org/api/concerts"),now)).items.length,0);
});

test("round 2 adds unique schedules across all pages, replay is safe and expired shows disappear", async t => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const released = new URL("../../nationwide-research-round2/release/", dir);
  const sources: Record<string, string> = {};
  const batches = [dir, released].flatMap(folder => {
    Object.assign(sources, JSON.parse(readFileSync(new URL("sources.json", folder), "utf8")));
    return readdirSync(folder).filter(f => f.startsWith("catalog-batch-")).sort().map(f =>
      JSON.parse(readFileSync(new URL(f, folder), "utf8")) as {version: 1; items: ReviewedCatalogItem[]});
  });
  const items = batches.flatMap(b => b.items);
  const ref = "https://github.com/dinhvien04/EventLink_AI/commit/" + "c".repeat(40);
  const now = "2026-12-30T12:00:00.000Z";
  assert.equal(items.length, 69);
  assert.equal(new Set(items.map(i => i.sourceId + "|" + i.occurrenceKey)).size, items.length);
  const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");
  assert.equal(new Set(items.map(({event: e}) =>
    [e.startsAt, fold(e.title), fold(e.venue ?? ""), fold(e.city ?? "")].join("|"))).size, items.length);
  for (const [id, url] of Object.entries(sources)) {
    assert.equal(configuredTrust().sourceType(url), "unknown");
    await db.query({sql:"INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",params:[id,url,now]});
  }
  for (const batch of batches) {
    for (const status of ["imported", "replayed"]) {
      const results = await importReviewedCatalog(db, {...batch,reviewRef:ref}, ref, now);
      assert.ok(results.every(r => r.status === status));
    }
  }
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await queryCatalog(db, {locale:"vi"}, now, {limit:20, cursor});
    for (const e of page.events) {
      assert.ok(!seen.has(e.id));
      seen.add(e.id);
      assert.deepEqual(e.offers, []);
      assert.equal(e.accessibility.status, "unknown");
      if (e.evidence[0].sourceType === "secondary") assert.equal(e.officialUrl, null);
    }
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  assert.deepEqual(seen, new Set(items.map(i => i.event.id)));
  const concerts = await listConcerts(db, new Request("https://example.org/api/concerts?limit=40"), now);
  assert.equal(concerts.items.length, 18);
  assert.equal((await queryCatalog(db, {locale:"vi",keyword:"concerts",city:"Hà Nội"}, now)).events.length, 6);
  assert.equal((await queryCatalog(db, {locale:"vi"}, "2027-03-27T17:00:00.000Z")).events.length, 0);
});
