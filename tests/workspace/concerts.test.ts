import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture, T0, tick } from "./fixtures.ts";
import { sql } from "../../src/server/db/client.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { listConcerts, concertHistory, createConcertControllers } from "../../src/server/db/concerts/catalog.ts";
import { createConcertCronHandler } from "../../src/server/db/concerts/job.ts";
import { searchConcertCatalogTool } from "../../src/server/db/concerts/ai-tool.ts";
import { runConcertSync, type CollectedConcert } from "../../src/server/db/concerts/sync.ts";
const url="https://organizer.fixture.example.org/concert";
const id=(c:string)=>"event_"+c.repeat(24), offer="offer_"+"b".repeat(24);
const req=(query="")=>new Request("https://fixture.example.org/api/concerts"+query);
function concert(c:string,at=T0,price=50000):CollectedConcert{
 const e=eventFixture({id:id(c),at,price,status:"SOLD_OUT"});
 e.category="concert";e.officialUrl=url;e.title="SYNTHETIC CONCERT "+c;
 e.evidence=e.evidence.map(v=>({...v,url}));
 e.evidence.push({...e.evidence[0],id:"artist-"+c,claim:"artist_names",excerpt:"Synthetic Artist"});
 e.evidence.push({...e.evidence[0],id:"sale-"+c,claim:"ticket_sale_start",excerpt:tick(24)});
 e.offers=e.offers.map(o=>({...o,id:offer,bookingUrl:url,evidenceIds:o.evidenceIds}));
 return {event:e,artistNames:["Synthetic Artist"],onSaleAt:tick(24),observedAt:at};
}
test("concert catalog filters, keyset pagination, unknown dates, and history are truthful",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 for(const c of ["a","c","d"])await persistCatalogEvent(db,concert(c).event,T0);
 const unknown={...concert("e").event,startsAt:null,endsAt:null};await persistCatalogEvent(db,unknown,T0);
 const education=eventFixture({id:id("f")});await persistCatalogEvent(db,education,T0);
 const first=await listConcerts(db,req("?limit=2"),T0);
 assert.deepEqual(first.items.map(x=>x.event.id),[id("a"),id("c")]);assert.ok(first.nextCursor);assert.equal(first.lastSuccessfulSyncAt,null);
 const next=await listConcerts(db,req("?limit=2&cursor="+first.nextCursor),T0);
 assert.deepEqual(next.items.map(x=>x.event.id),[id("d"),id("e")]);assert.equal(next.nextCursor,null);
 assert.equal((await listConcerts(db,req("?city="+encodeURIComponent("Hà Nội")+"&from=2026-12-30&to=2026-12-30"),T0)).items.length,3);
 assert.equal((await listConcerts(db,req("?keyword=%25"),T0)).items.length,0);
 assert.deepEqual((await concertHistory(db,req("?offerId="+offer),id("a"),T0)).observations,[]);
 const controllers=createConcertControllers(()=>db);
 assert.equal((await controllers.list(req("?limit=99"))).status,400);
 assert.equal((await controllers.history(req("?offerId="+offer),id("f"))).status,404);
});
test("leased source collector persists artist/sale and changed ticket history idempotently, no duplicate catalog",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const env=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(env===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=env;});
 await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)","source",url,"event",T0));
 let clock=T0,price=50000,calls=0;
 const collect=async()=>{calls++;return {sourceId:"source",items:[concert("a",clock,price),concert("a",clock,price)],warnings:[],complete:true};};
 assert.deepEqual((await runConcertSync(db,collect,{now:()=>clock})).status,"success");
 assert.equal((await runConcertSync(db,collect,{now:()=>clock})).status,"idle");
 assert.equal(calls,1);
 const first=await listConcerts(db,req("?keyword=Synthetic%20Artist"),clock);
 assert.deepEqual((await searchConcertCatalogTool(db,{keyword:"Synthetic Artist"},clock)).persistedEventIds,[id("a")]);
 assert.equal(first.items.length,1);assert.deepEqual(first.items[0].artistNames,["Synthetic Artist"]);assert.equal(first.items[0].onSaleAt,tick(24));assert.equal(first.lastSuccessfulSyncAt,clock);
 clock=tick(6);price=60000;
 assert.equal((await runConcertSync(db,collect,{now:()=>clock})).saved,1);
 const hist=await concertHistory(db,req("?offerId="+offer),id("a"),clock);
 assert.deepEqual(hist.observations.map(x=>x.priceMin),[50000,60000]);
 // Force a retry at the exact same observed timestamp (fixture-only admin action).
 await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",clock,"source"));
 assert.equal((await runConcertSync(db,collect,{now:()=>clock})).status,"success");
 assert.equal((await concertHistory(db,req("?offerId="+offer),id("a"),clock)).observations.length,2);
 assert.equal((await listConcerts(db,req(),clock)).items.length,1);
});
test("unreviewed source does not invoke collector and an empty registry is idle",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());let calls=0;
 const collect=async()=>{calls++;throw new Error("should not call");};
 assert.equal((await runConcertSync(db,collect,{now:()=>T0})).status,"idle");
 await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)","unreviewed","https://unreviewed.example.org/event","event",T0));
 const blocked=await runConcertSync(db,collect,{now:()=>T0});
 assert.equal(blocked.status,"failed");assert.ok(blocked.warnings.includes("SOURCE_NOT_REVIEWED"));assert.equal(calls,0);
});

test("cron refuses disabled or unauthenticated calls before DB access",async()=>{
 let touched=0,called=0;
 const make=(enabled:string)=>createConcertCronHandler(async()=>{called++;throw new Error("not reached");},{env:()=>({CONCERT_CRON_ENABLED:enabled,CRON_SECRET:"x".repeat(40)}),db:()=>{touched++;throw new Error("not reached");}});
 const request=new Request("https://fixture.example.org/api/concerts/cron");
 assert.equal((await make("0")(request)).status,503);
 assert.equal((await make("1")(request)).status,401);
 assert.equal(touched,0);assert.equal(called,0);
});

test("real collector adapter and catalog persistence share stable event and offer IDs",async t=>{
 const {collectConcertBatch}=await import("../../src/server/concerts/collector.ts");
 const {fixtureEvent,fixturePage,FIXTURE_TIME}=await import("../events/fixtures.ts");
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const env=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(env===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=env;});
 const source="https://organizer.fixture.example.org/fixture-concert";
 await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)","adapter-source",source,"event",FIXTURE_TIME));
 const result=await runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
  budget.useRead();
  return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC integration concert",
   performer:{"@type":"Person",name:"Synthetic Artist"},
   offers:{"@type":"Offer",name:"SYNTHETIC General",price:100000,priceCurrency:"VND",availability:"InStock",availabilityStarts:"2026-12-27T12:00:00+07:00"}}),u,FIXTURE_TIME);
 }}),{now:()=>FIXTURE_TIME});
 assert.equal(result.status,"success");assert.equal(result.saved,1);
 const page=await listConcerts(db,req(),FIXTURE_TIME);
 assert.equal(page.items.length,1);assert.deepEqual(page.items[0].artistNames,["Synthetic Artist"]);
 const e=page.items[0].event;
 const history=await concertHistory(db,req("?offerId="+e.offers[0].id),e.id,FIXTURE_TIME);
 assert.equal(history.observations[0].priceMin,100000);
});
