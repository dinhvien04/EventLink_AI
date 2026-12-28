import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture,T0,tick } from "./fixtures.ts";
import { fromNeon } from "../../src/server/db/neon.ts";
import { one,sql,type WorkspaceDb } from "../../src/server/db/client.ts";
import { importReviewedCatalog,type ReviewedCatalogManifest } from "../../src/server/db/catalog-import.ts";
import { catalogQueryParams,queryCatalog } from "../../src/server/db/catalog-search.ts";
import { createWorkspaceEventGateway } from "../../src/server/db/event-gateway.ts";
import { EventService } from "../../src/server/events/service.ts";
import { RetrievalError } from "../../src/server/search/types.ts";
import { reserveQuota } from "../../src/server/db/session.ts";
import { concertHistory } from "../../src/server/db/concerts/catalog.ts";
const review="https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40);
const id=(n:number)=>"event_"+n.toString(16).padStart(24,"0");
const offerId="offer_"+"b".repeat(24);
const source=(n:number)=>"catalog-test-source-"+n;
function manifest(n:number,at=T0,price=50000):ReviewedCatalogManifest {
 const event=eventFixture({id:id(n),at,price,status:"AVAILABLE_VERIFIED"});
 const url="https://example.com/catalog-"+n;
 event.title="Đêm nhạc Ánh Dương TEST ONLY "+n;event.category="concert";event.city="Thành phố Hồ Chí Minh";event.officialUrl=url;
 event.evidence=event.evidence.map(e=>({...e,url}));
 event.evidence.push({...event.evidence[0],id:"identity-"+n,claim:"event_identity"},{...event.evidence[0],id:"artist-"+n,claim:"artist_names",excerpt:"performer.name=Ca sĩ Đặng Ánh"});
 event.offers[0]={...event.offers[0],id:offerId,bookingUrl:url};
 if(n===2)event.startsAt=null;
 if(n===2)event.endsAt=null;
 return {version:1,reviewRef:review,items:[{sourceId:source(n),occurrenceKey:"test-occurrence-"+n,observedAt:at,event,artistNames:["Ca sĩ Đặng Ánh"]}]};
}
async function setup(db:WorkspaceDb,n:number){
 await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",source(n),"https://example.com/catalog-"+n,T0));
}
async function check(db:WorkspaceDb){
 const old=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="example.com";
 try{
  for(const n of [1,2,3,4,5,6])await setup(db,n);
  const first=manifest(1);
  assert.equal((await importReviewedCatalog(db,first,review,T0))[0].status,"imported");
  assert.equal((await importReviewedCatalog(db,first,review,T0))[0].status,"replayed");
  assert.equal((await one<{n:number}>(db,"SELECT count(*) AS n FROM workspace_catalog_imports"))?.n,1);
  assert.equal((await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE bucket='catalog-ingest'"))?.used,1);
  const next=manifest(1,tick(1),80000);
  assert.equal((await importReviewedCatalog(db,next,review,tick(1)))[0].status,"imported");
  assert.equal((await importReviewedCatalog(db,first,review,tick(1)))[0].status,"stale");
  await assert.rejects(importReviewedCatalog(db,manifest(1,tick(1),9999),review,tick(1)),/conflicts/);
  const history=await concertHistory(db,new Request("https://example.com/api/concerts/history?offerId="+offerId),id(1),tick(1));
  assert.equal(history.observations.length,2);assert.equal(history.observations[1].priceMin,80000);
  const other=manifest(2);await importReviewedCatalog(db,other,review,tick(1));
  const dup=manifest(3);dup.items[0].event.title=first.items[0].event.title;
  await assert.rejects(importReviewedCatalog(db,dup,review,tick(1)));
  assert.equal(await one(db,"SELECT id FROM workspace_events WHERE id=?",id(3)),null);
  const bad=manifest(3);bad.items[0].event.evidence=bad.items[0].event.evidence.filter(e=>e.claim!=="event_identity");
  await assert.rejects(importReviewedCatalog(db,bad,review,tick(1)),/Reviewed source/);
  await assert.rejects(importReviewedCatalog(db,manifest(3),review.replace(/a$/,"b"),tick(1)),/Reviewed source/);
  const concurrent=manifest(4);
  const completed=await Promise.all([importReviewedCatalog(db,concurrent,review,tick(1)),importReviewedCatalog(db,concurrent,review,tick(1))]);
  assert.equal(completed.flat().filter(r=>r.status==="imported").length,1);
  assert.equal(completed.flat().filter(r=>r.status==="replayed").length,1);
  const args={keyword:"dang anh",city:"TP HCM",locale:"vi" as const,categories:["concert" as const]};
  const page1=await queryCatalog(db,args,tick(1),{limit:1});
  assert.equal(page1.events.length,1);assert.ok(page1.nextCursor);
  const page2=await queryCatalog(db,args,tick(1),{limit:2,cursor:page1.nextCursor!});
  assert.equal(page2.events.length,2);assert.ok(!page2.events.some(e=>e.id===page1.events[0].id));assert.equal(page2.nextCursor,null);
  assert.equal(page2.events[1].startsAt,null);
  assert.ok([...page1.events,...page2.events].every(e=>e.offers.every(o=>o.status==="UNKNOWN")));
  assert.equal((await queryCatalog(db,{keyword:"ĐÊM NHẠC ánh dương",locale:"vi"},tick(1))).events.length,3);
  assert.equal((await queryCatalog(db,{keyword:"concert",locale:"vi"},tick(1))).events.length,3);
  assert.equal((await queryCatalog(db,{keyword:"concert dang anh",locale:"vi"},tick(1))).events.length,3);
  assert.equal((await queryCatalog(db,{...args,maxBudget:60000},tick(1))).events.length,2);
  assert.equal((await queryCatalog(db,{...args,maxBudget:100000},tick(8))).events.length,0);
  assert.equal((await queryCatalog(db,{...args,dateFrom:"2026-12-30",dateTo:"2026-12-30"},tick(1))).events.length,2);
  assert.equal((await queryCatalog(db,{...args,keyword:"x' OR 1=1 --"},tick(1))).events.length,0);
  assert.equal((await queryCatalog(db,args,tick(1),{trust:{sourceType:()=>"unknown"}})).events.length,0);
  await assert.rejects(queryCatalog(db,args,tick(1),{cursor:"!"}),/Invalid catalog cursor/);
  assert.throws(()=>catalogQueryParams(new URL("https://example.com/?limit=1&limit=2")));
  assert.throws(()=>catalogQueryParams(new URL("https://example.com/?limit=99")));
  let calls=0;
  const service=new EventService({providers:[{name:"tavily",async search(){calls++;throw new RetrievalError("UNAVAILABLE");}},{name:"exa",async search(){calls++;throw new RetrievalError("UNAVAILABLE");}}],now:()=>Date.parse(tick(1))});
  const gateway=createWorkspaceEventGateway(db,service,()=>tick(1),{catalogFirst:true});
  const hit=await gateway.searchEvents(args);assert.equal(hit.searchSource,"catalog");assert.equal(hit.events.length,3);assert.equal(calls,0);
  assert.equal(await one(db,"SELECT bucket FROM workspace_quota WHERE bucket LIKE 'retrieval:%'"),null);
  const miss=await gateway.searchEvents({keyword:"zzz-no-result",locale:"vi"});
  assert.equal(miss.events.length,0);assert.ok(miss.warnings.includes("CATALOG_PROVIDER_UNAVAILABLE"));assert.ok(calls>0);
  await reserveQuota(db,"retrieval:source-operations",80,tick(1),79);
  const exhausted=await gateway.searchEvents({keyword:"zzz-no-credit",locale:"vi"});
  assert.ok(exhausted.warnings.includes("CATALOG_PROVIDER_UNAVAILABLE"));
  assert.equal((await gateway.searchEvents(args)).events.length,3);
  const omission=manifest(1,tick(2));omission.items[0].event.offers=[];
  await importReviewedCatalog(db,omission,review,tick(2));
  const retained=await one<{status:string;price_min:number|null}>(db,"SELECT status,price_min FROM workspace_offers WHERE event_id=? AND id=?",id(1),offerId);
  assert.equal(retained?.status,"UNKNOWN");assert.equal(retained?.price_min,null);
  const unmatchedArtist=manifest(3);unmatchedArtist.items[0].artistNames=["Unsubstantiated name"];
  await assert.rejects(importReviewedCatalog(db,unmatchedArtist,review,tick(2)),/Reviewed source/);
  const left=manifest(5,tick(2)),right=manifest(6,tick(2));
  right.items[0].event.title=left.items[0].event.title;
  const crossSource=await Promise.allSettled([importReviewedCatalog(db,left,review,tick(2)),importReviewedCatalog(db,right,review,tick(2))]);
  assert.equal(crossSource.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(crossSource.filter(r=>r.status==="rejected").length,1);
 }finally{
  if(old===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=old;
 }
}
test("SQLite catalog: reviewed import, retry, dedup, history, Vietnamese search, pagination, quota bypass",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());await check(db);
});
const testUrlFile=process.env.EVENTLINK_CATALOG_TEST_URL_FILE;
test("Neon isolated database: actual migrations, indexed catalog, atomic imports, history, concurrent replay and offline search",{skip:!testUrlFile,timeout:180000},async()=>{
 const url=readFileSync(testUrlFile!,"utf8").trim();
 assert.match(new URL(url).pathname,/^\/eventlink_catalog_test_[a-z0-9_]+$/);
 const db=fromNeon(url);
 assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_catalog_test_guard"))?.marker,"eventlink-catalog-test-v1");
 assert.equal((await one<{n:number}>(db,"SELECT count(*) AS n FROM pg_indexes WHERE indexname IN ('workspace_catalog_event_text','workspace_catalog_artist_text','workspace_catalog_city_start','workspace_catalog_start','workspace_catalog_evidence_recent','workspace_catalog_identity_proof') AND schemaname='public'"))?.n,6);
 // This guard-marked database was created exclusively for this suite. Clean
 // only these fixture IDs and test quota buckets, including failed reruns.
 const cleanup=()=>db.batch([
  ...[1,2,3,4,5,6].map(n=>sql("DELETE FROM workspace_events WHERE id=?",id(n))),
  ...[1,2,3,4,5,6].map(n=>sql("DELETE FROM workspace_concert_sources WHERE id=?",source(n))),
  sql("DELETE FROM workspace_quota WHERE bucket='catalog-ingest' OR bucket LIKE 'retrieval:%'"),
 ]);
 await cleanup();
 try{await check(db);}finally{await cleanup();}
});
