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
 e.evidence.push({...e.evidence[0],id:"sale-"+c,claim:"ticket_sale_start",excerpt:"Offer.availabilityStarts="+tick(24)});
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
 assert.equal(page.items[0].onSaleAt,"2026-12-27T05:00:00.000Z");
 assert.ok(page.items[0].event.evidence.some(e=>e.claim==="ticket_sale_start"&&e.excerpt==="Offer.availabilityStarts=2026-12-27T05:00:00.000Z"));
 const e=page.items[0].event;
 const history=await concertHistory(db,req("?offerId="+e.offers[0].id),e.id,FIXTURE_TIME);
 assert.equal(history.observations[0].priceMin,100000);
});

test("sync and public catalog require the same unambiguous canonical sale instant in source evidence",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const env=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(env===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=env;});
 await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)","source",url,"event",T0));
 const good=concert("a"), mismatch=concert("b"), missing=concert("c"), conflict=concert("d"), malformed=concert("e"), unreviewed=concert("f"), stale=concert("0");
 mismatch.onSaleAt=tick(25);
 missing.event.evidence.find(e=>e.claim==="ticket_sale_start")!.excerpt=null;
 conflict.event.evidence.push({...conflict.event.evidence.find(e=>e.claim==="ticket_sale_start")!,id:"other-sale",excerpt:"Offer.availabilityStarts="+tick(25)});
 malformed.onSaleAt="2026-02-30T12:00:00.000Z";
 unreviewed.event.evidence.find(e=>e.claim==="ticket_sale_start")!.url="https://unreviewed.example.org/event";
 stale.event.evidence.find(e=>e.claim==="ticket_sale_start")!.retrievedAt=tick(-3);
 const items=[good,mismatch,missing,conflict,malformed,unreviewed,stale];
 const report=await runConcertSync(db,async()=>({sourceId:"source",items,warnings:[],complete:true}),{now:()=>T0});
 assert.equal(report.saved,items.length,"an invalid optional sale time must not lose the concert");
 assert.equal(report.status,"partial");assert.ok(report.warnings.includes("SALE_EVIDENCE_INCOMPLETE"));
 const result=await listConcerts(db,req(),T0);
 assert.equal(result.items.length,items.length);
 assert.equal(result.lastSuccessfulSyncAt,null,"partial source run is not a successful sync");
 for(const item of result.items){
  assert.equal(item.onSaleAt,item.event.id===good.event.id?tick(24):null,item.event.id);
  assert.equal(item.event.evidence.some(e=>e.claim==="ticket_sale_start"),item.event.id===good.event.id);
 }
 // Checking the persisted boundary as well as API output protects all readers.
 const rows=(await db.query<{event_id:string;on_sale_at:string|null}>(sql("SELECT event_id,on_sale_at FROM workspace_concert_meta"))).rows;
 assert.equal(rows.length,items.length);
 for(const row of rows)assert.equal(row.on_sale_at,row.event_id===good.event.id?tick(24):null);
 // A legacy/inconsistent stored timestamp cannot be surfaced by an API read.
 await db.query(sql("UPDATE workspace_concert_meta SET on_sale_at=? WHERE event_id=?",tick(26),good.event.id));
 const legacy=(await listConcerts(db,req("?keyword=SYNTHETIC%20CONCERT%20a"),T0)).items[0];
 assert.equal(legacy.onSaleAt,null);
 assert.equal(legacy.event.evidence.some(e=>e.claim==="ticket_sale_start"),false);
});

test("public sale projection uses the matching latest metadata snapshot, not older sale evidence",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const env=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(env===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=env;});
 await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)","source",url,"event",T0));
 let clock=T0;
 const collect=async()=>{
  const item=concert("a",clock);
  if(clock!==T0){
   item.onSaleAt=tick(25);
   const proof=item.event.evidence.find(e=>e.claim==="ticket_sale_start")!;
   proof.id="sale-new";proof.excerpt="Offer.availabilityStarts="+tick(25);
  }
  return {sourceId:"source",items:[item],warnings:[],complete:true};
 };
 await runConcertSync(db,collect,{now:()=>clock});
 clock=tick(6);
 await runConcertSync(db,collect,{now:()=>clock});
 const item=(await listConcerts(db,req(),clock)).items[0];
 assert.equal(item.onSaleAt,tick(25));
 assert.deepEqual(item.event.evidence.filter(e=>e.claim==="ticket_sale_start").map(e=>e.excerpt),["Offer.availabilityStarts="+tick(25)]);
 // Metadata alone is not sufficient if the source proof is no longer public.
 await db.query(sql("UPDATE workspace_evidence SET excerpt=? WHERE event_id=? AND id=?","Offer.availabilityStarts="+tick(26),item.event.id,"sale-new"));
 const invalid=(await listConcerts(db,req(),clock)).items[0];
 assert.equal(invalid.onSaleAt,null);
 assert.equal(invalid.event.evidence.some(e=>e.claim==="ticket_sale_start"),false);
});

test('authenticated cron refuses a trusted enabled source without a separate current collection permission', async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const original=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS='organizer.fixture.example.org';
 t.after(()=>{if(original===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=original;});
 await db.query(sql('INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)','source',url,'event','2020-01-01T00:00:00.000Z'));
 let calls=0;
 const secret='x'.repeat(40);
 const handler=createConcertCronHandler(async()=>{calls++;return {sourceId:'source',items:[],warnings:[],complete:true};},
  {db:()=>db,env:()=>({CONCERT_CRON_ENABLED:'1',CRON_SECRET:secret})});
 const response=await handler(new Request('https://fixture.example.org/api/concerts/cron',{headers:{authorization:'Bearer '+secret}}));
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(calls,0);
 assert.equal(body.data.status,'failed');
 assert.ok(body.data.warnings.includes('SOURCE_COLLECTION_PERMISSION_MISSING'));
});

test('collection permission is exact, expires, rejects ambiguous or partial attestations and allows a valid cron collection',async t=>{
 const {collectionPermissionFor}=await import('../../src/server/concerts/collection-permission.ts');
 const source={id:'source',url,kind:'event' as const};
 const attestation={sourceId:source.id,sourceUrl:url,kind:'event',detailUrls:[],permissionRef:'synthetic-permission-001',expiresAt:'2030-01-01T00:00:00.000Z',scope:'scheduled_read_store_display_notify'};
 const resolve=(v:unknown,at=T0)=>collectionPermissionFor(source,at,JSON.stringify(v));
 assert.ok(resolve([attestation]));
 for(const invalid of [[],[attestation,attestation],[{...attestation,scope:'interactive_read_only'}],[{...attestation,permissionRef:''}],
  [{...attestation,sourceUrl:url+'/other'}],[{...attestation,sourceId:'different'}],[{...attestation,kind:'listing'}],
  [{...attestation,detailUrls:[url+'/other']}],[{...attestation,expiresAt:T0}],[{...attestation,expiresAt:'2030-01-01'}],
  [attestation,{...attestation,sourceId:'other',expiresAt:'invalid'}]]) assert.equal(resolve(invalid),null);
 assert.equal(resolve([attestation],attestation.expiresAt),null);
 const manifest=JSON.stringify([attestation]);
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const old=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS='organizer.fixture.example.org';
 t.after(()=>{if(old===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=old;});
 await db.query(sql('INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)',source.id,url,source.kind,'2020-01-01T00:00:00.000Z'));
 const {collectConcertBatch}=await import('../../src/server/concerts/collector.ts');
 const {fixturePage,fixtureEvent}=await import('../events/fixtures.ts');
 let reads=0;
 const secret='x'.repeat(40);
 // Synthetic fixture at the real cron clock; no provider HTTP.
 const handler=createConcertCronHandler((s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
  assert.deepEqual(o.allowedUrls,[url]);assert.equal(u,url);reads++;budget.useRead();
  return fixturePage(fixtureEvent({'@type':'MusicEvent',name:'SYNTHETIC authorized concert'}),u,o.now);
 }}),{db:()=>db,env:()=>({CONCERT_CRON_ENABLED:'1',CRON_SECRET:secret,EVENTLINK_CONCERT_COLLECTION_PERMISSIONS:manifest})});
 const response=await handler(new Request('https://fixture.example.org/api/concerts/cron',{headers:{authorization:'Bearer '+secret}}));
 const body=await response.json();
 assert.equal(response.status,200);assert.equal(reads,1);assert.equal(body.data.saved,1);
});
