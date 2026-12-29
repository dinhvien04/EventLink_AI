import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {test} from "node:test";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {importReviewedCatalog} from "../../src/server/db/catalog-import.ts";
import {queryCatalog} from "../../src/server/db/catalog-search.ts";
import {listConcerts} from "../../src/server/db/concerts/catalog.ts";
import {configuredTrust} from "../../src/server/events/extraction.ts";
import {manualCatalogTrust} from "../../src/server/events/manual-catalog-trust.ts";
import {reviewedScheduleUrls} from "../../src/server/events/reviewed-schedule-urls.ts";
import type {ReviewedCatalogItem} from "../../src/server/db/catalog-import.ts";
import {getCatalogEvent} from "../../src/server/db/catalog.ts";
const dir=new URL("../../docs/nationwide-research-2026-12-29/release/",import.meta.url);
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
 assert.deepEqual([...reviewedScheduleUrls].sort(),Object.values(sources).sort());
 for(const [id,url] of Object.entries(sources)){
   assert.equal(configuredTrust().sourceType(url),"unknown");
   assert.equal(manualCatalogTrust().sourceType(url),"official_organizer");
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
 assert.ok(concerts.items.every(i=>i.event.officialUrl&&i.event.offers.length===0&&i.artistNames.length===0));
 const expired="2027-01-04T00:00:00.000Z";
 assert.equal((await queryCatalog(db,{locale:"vi"},expired)).events.length,0);
 assert.equal((await listConcerts(db,new Request("https://example.org/api/concerts"),expired)).items.length,0);
 assert.ok(await getCatalogEvent(db,items[0].event.id,expired));
 process.env.EVENTLINK_MANUAL_CATALOG_URLS="[]";
 assert.equal((await queryCatalog(db,{locale:"vi"},now)).events.length,0);
 assert.equal((await listConcerts(db,new Request("https://example.org/api/concerts"),now)).items.length,0);
});
