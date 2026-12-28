import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { one,sql, type WorkspaceDb } from "../../src/server/db/client.ts";
import { fromNeon } from "../../src/server/db/neon.ts";
import { assistantQuotaBucket,cleanExpiredWorkspace,eraseWorkspaceRequest,reserveAssistantInference,reserveQuota,sessionFor } from "../../src/server/db/session.ts";
import { getCatalogEvent,persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { createImpact,listImpact } from "../../src/server/impact/index.ts";
import { addWatch,listNotifications,listWatches,runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { publicCatalogEvent } from "../../src/server/events/catalog-view.ts";
import { createEventControllers } from "../../src/server/events/controller.ts";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { configuredLimits,LimitGate } from "../../src/server/search/limits.ts";
import { fixtureEvent,fixturePage,official } from "../events/fixtures.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture,officialEvidence,T0,tick } from "./fixtures.ts";

const req=(cookie?:string,consent=true,origin="https://workspace.example.test")=>new Request("https://workspace.example.test/api/impact/workspace",{
 method:"DELETE",headers:{"content-type":"application/json",origin,...(cookie?{cookie}:{})},body:JSON.stringify({consent})
});
async function erasure(db:WorkspaceDb){
 const now=new Date().toISOString();
 const user=await sessionFor(req(),db,now),other=await sessionFor(req(),db,now);
 const cookie=user.setCookie!.split(";")[0];
 const bucket=await assistantQuotaBucket(user.ownerId,now),otherBucket=await assistantQuotaBucket(other.ownerId,now);
 assert.equal(await reserveAssistantInference(db,user.ownerId,now),true);
 assert.equal(await reserveAssistantInference(db,other.ownerId,now),true);
 const measure={currency:"VND",baseline:{label:"Expected",cost:100000,minutes:60},comparison:{label:"Actual",cost:90000,minutes:50},basis:"user_recorded"};
 await createImpact(db,user.ownerId,measure,now);await createImpact(db,other.ownerId,measure,now);
 assert.equal(await reserveQuota(db,"session:"+user.ownerId,100,now,99),true);
 assert.equal(await reserveQuota(db,"session:"+user.ownerId,100,now),false);
 const used=(await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE bucket=? AND period=?","workspace-api",now.slice(0,10)))!.used;
 assert.equal(await reserveQuota(db,"workspace-api",2500,now,2500-used),true);
 assert.equal((await eraseWorkspaceRequest(req(cookie,false),()=>db)).status,403);
 assert.equal((await eraseWorkspaceRequest(req(cookie,true,"https://evil.example.test"),()=>db)).status,403);
 const done=await eraseWorkspaceRequest(req(cookie),()=>db);
 assert.equal(done.status,200);assert.match(done.headers.get("set-cookie")!,/Max-Age=0/);
 assert.equal(await one(db,"SELECT id FROM workspace_sessions WHERE id=?",user.ownerId),null);
 assert.deepEqual(await listImpact(db,user.ownerId),[]);
 assert.equal((await listImpact(db,other.ownerId)).length,1);
 assert.equal(await one(db,"SELECT bucket FROM workspace_quota WHERE bucket=?",bucket),null);
 assert.equal(await one(db,"SELECT bucket FROM workspace_quota WHERE bucket=?","session:"+user.ownerId),null);
 assert.ok(await one(db,"SELECT bucket FROM workspace_quota WHERE bucket=?",otherBucket));
 assert.ok(await one(db,"SELECT bucket FROM workspace_quota WHERE bucket=?","assistant:day"));
 assert.equal(await reserveAssistantInference(db,user.ownerId,now),false);
 assert.equal(await one(db,"SELECT bucket FROM workspace_quota WHERE bucket=?",bucket),null);
 assert.equal((await eraseWorkspaceRequest(req(cookie),()=>db)).status,200);
 assert.equal((await eraseWorkspaceRequest(req(),()=>{throw new Error("A no-cookie erase must never access DB");})).status,200);
}
test("privacy erasure bypasses exhausted request quota, deletes pseudonyms and preserves global counters/other owners",async()=>{
 const db=new SqliteWorkspace();try{await erasure(db);}finally{db.close();}
});
test("public cold-start projection hides stale prices, private flags and non-status evidence",async()=>{
 const db=new SqliteWorkspace();try{
  const getPublicCatalogEvent=async(id:string,now:string)=>{const e=await getCatalogEvent(db,id,now);return e?publicCatalogEvent(e,now):null;};
  const missing=await getPublicCatalogEvent("not-found",T0);assert.equal(missing,null);
  const event=eventFixture({status:"AVAILABLE_VERIFIED"});event.officialUrl=official;event.evidence=event.evidence.map(e=>({...e,url:official}));event.offers[0].bookingUrl=official;const access={...officialEvidence(T0,"access"),url:official,claim:"accessibility"};event.evidence.push(access);event.accessibility={status:"verified",details:"Synthetic accessibility fixture",evidenceIds:[access.id]};await persistCatalogEvent(db,event,T0);
  const fresh=await getPublicCatalogEvent(event.id,T0);assert.equal(fresh?.offers[0].status,"AVAILABLE_VERIFIED");assert.equal(fresh?.offers[0].priceMax,50000);assert.equal(fresh?.accessibility.status,"verified");
  assert.equal("priceSourceAvailable" in fresh!.offers[0],false);assert.equal("lastObservedStatus" in fresh!.offers[0],false);
  const stale=await getPublicCatalogEvent(event.id,tick(7));assert.equal(stale?.offers[0].status,"UNKNOWN");assert.equal(stale?.offers[0].priceMax,null);assert.equal(stale?.offers[0].currency,null);assert.equal(stale?.accessibility.status,"unknown");
  const priceOnly=eventFixture({id:"price-only"});await persistCatalogEvent(db,priceOnly,T0);
  assert.equal((await getPublicCatalogEvent(priceOnly.id,T0))?.offers[0].status,"UNKNOWN");
  const closed=eventFixture({id:"closed",status:"CLOSED_OR_ENDED"});closed.evidence=closed.evidence.map(e=>e.claim==="ticket_status"?{...e,claim:"event_closed"}:e);await persistCatalogEvent(db,closed,T0);assert.equal((await getCatalogEvent(db,closed.id,T0))?.offers[0].status,"CLOSED_OR_ENDED");
 }finally{db.close();}
});
test("lease expiration and non-ticket evidence cannot report success or establish availability",async()=>{
 const db=new SqliteWorkspace();try{
  const owner=await sessionFor(req(),db,T0);const event=eventFixture();await persistCatalogEvent(db,event,T0);
  await addWatch(db,owner.ownerId,{eventId:event.id,consent:true},T0);
  const oneCheck=await runWatchScheduler(db,async()=>({status:"AVAILABLE_VERIFIED",checkedAt:T0,evidence:[{...officialEvidence(),claim:"ticket_offer"}]}),{now:()=>T0,maxChecks:1});
  assert.equal(oneCheck.checked,1);assert.equal((await listWatches(db,owner.ownerId,T0))[0].status,"UNKNOWN");
  let now=tick(13);
  const result=await runWatchScheduler(db,async()=>{now=tick(13.2);return {status:"AVAILABLE_VERIFIED",checkedAt:now,evidence:[officialEvidence(now)]};},{now:()=>now,maxChecks:1});
  assert.equal(result.checked,0);assert.equal(result.deferred,1);assert.deepEqual(await listNotifications(db,owner.ownerId),[]);
  await cleanExpiredWorkspace(db,now);
 }finally{db.close();}
});
const liveFile=process.env.EVENTLINK_NEON_TEST_URL_FILE;
test("live isolated Neon: exhausted-quota erasure, pseudonyms, owner-bound quota",{skip:!liveFile,timeout:120_000},async()=>{
 const db=fromNeon(readFileSync(liveFile!,"utf8").trim());
 assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-schema-test");
 await erasure(db);
});
test("live isolated Neon: limited runtime role DML and trigger permissions",{skip:!liveFile||process.env.EVENTLINK_NEON_TEST_LIMITED_ROLE!=="1",timeout:120_000},async()=>{
 const db=fromNeon(readFileSync(liveFile!,"utf8").trim());
 assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-schema-test");
 // Role and grants created only in fresh test DB. SET LOCAL is transaction-scoped.
 const results=await db.batch([sql("SET LOCAL ROLE workspace_issue4_runtime"),sql("SELECT current_user AS role, has_schema_privilege(current_user,'public','CREATE') AS can_create, has_table_privilege(current_user,'workspace_sessions','TRUNCATE') AS can_truncate"),sql("INSERT INTO workspace_quota(bucket,period,used) VALUES(?,?,?)","least-priv-"+crypto.randomUUID(),"2026-12-28",1)]);
 assert.equal(results[1].rows[0].role,"workspace_issue4_runtime");assert.equal(results[1].rows[0].can_create,false);assert.equal(results[1].rows[0].can_truncate,false);assert.equal(results[2].changes,1);
 // Full workflow under role using transaction-local role on each call.
 const limited:WorkspaceDb={dialect:"postgres",async query<T>(s:Parameters<WorkspaceDb["query"]>[0]){return (await db.batch([sql("SET LOCAL ROLE workspace_issue4_runtime"),s]))[1] as import("../../src/server/db/client.ts").QueryResult<T>;},async batch(stmts){return (await db.batch([sql("SET LOCAL ROLE workspace_issue4_runtime"),...stmts])).slice(1);}};
 const event=eventFixture({id:"limited-role-fixture",status:"UPCOMING_RELEASE"});await persistCatalogEvent(limited,event,T0);
 // Avoid the exhausted ordinary workspace quota from the preceding privacy test:
 // use the already-tested repository directly with synthetic owner and scoped role.
 const owner=crypto.randomUUID();await limited.query(sql("INSERT INTO workspace_sessions(id,created_at,expires_at) VALUES(?,?,?)",owner,T0,tick(48)));
 await addWatch(limited,owner,{eventId:event.id,consent:true},T0);
 assert.equal((await listWatches(limited,owner,T0)).length,1);
 const release=tick(1);
 await runWatchScheduler(limited,async()=>({status:"UPCOMING_RELEASE",checkedAt:T0,evidence:[officialEvidence()],releaseAt:release}),{now:()=>T0,maxChecks:1});
 await runWatchScheduler(limited,async()=>({status:"ON_SALE_UNVERIFIED",checkedAt:release,evidence:[officialEvidence(release)]}),{now:()=>release,maxChecks:1});
 assert.ok((await listNotifications(limited,owner)).length>=1);
});

async function mergedBControllerFlow(db:WorkspaceDb){
 let now="2026-12-29T02:00:00.000Z";const clock=()=>now;let searches=0,reads=0;
 const api=()=>createEventControllers({db:()=>db,clock,service:new EventService({
  now:()=>Date.parse(clock()),trust:configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org"}),
  gate:new LimitGate(configuredLimits({EVENTLINK_PROVIDER_CALLS_PER_DAY:"6"}),()=>Date.parse(clock())),
  providers:[{name:"serper",async search(){searches++;return [{url:official,title:"Synthetic issue 4 fixture",snippet:"Synthetic fixture only",provider:"serper",retrievedAt:clock()}];}}],
  reader:async(url,budget)=>{budget.useRead();reads++;return fixturePage(fixtureEvent({name:"Synthetic issue 4 workshop",offers:{"@type":"Offer",name:"General registration",price:0,priceCurrency:"VND",availability:"https://schema.org/SoldOut"}}),url,clock());}
 })});
 const post=(path:string,data:unknown)=>new Request("https://fixture.example.org/api/events/"+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
 const result=await api().search(post("search",{locale:"vi",city:"Hà Nội"}));assert.equal(result.status,200);
 const found=(await result.json()).data;assert.equal(found.events.length,1);const id=found.events[0].id;
 assert.deepEqual(found.persistedEventIds,[id]);
 const before=reads;const cold=api();const detail=await cold.detail(id);assert.equal(detail.status,200);
 const snapshot=(await detail.json()).data.event;assert.equal(snapshot.id,id);assert.equal(snapshot.offers[0].status,"SOLD_OUT");
 assert.equal("lastObservedStatus" in snapshot.offers[0],false);assert.equal(reads,before);
 const verification=await cold.verify(post("verify",{eventId:id,offerId:found.events[0].offers[0].id}));assert.equal(verification.status,200);assert.equal((await verification.json()).data.status,"SOLD_OUT");
 assert.equal((await api().search(post("search",{locale:"vi",city:"Hà Nội"}))).status,200);
 assert.equal((await api().search(post("search",{locale:"vi",city:"Hà Nội"}))).status,200);assert.equal(searches,1);
 assert.equal((await api().search(post("search",{locale:"vi",city:"Hà Nội",keyword:"missing event"}))).status,200);
 assert.equal((await api().search(post("search",{locale:"vi",city:"Hà Nội",keyword:"another absent event"}))).status,429);assert.equal(searches,2);
 now="2026-12-29T09:00:01.000Z";const stale=(await (await api().detail(id)).json()).data.event;
 assert.equal(stale.offers[0].status,"UNKNOWN");assert.equal(stale.offers[0].priceMax,null);
}
test("merged B search/detail/verify controller: durable quota and public projection",async()=>{const db=new SqliteWorkspace();try{await mergedBControllerFlow(db);}finally{db.close();}});
test("live isolated Neon: merged B controller cold-start detail, verification and shared quota",{skip:!liveFile,timeout:120_000},async()=>{
 const db=fromNeon(readFileSync(liveFile!,"utf8").trim());
 assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-schema-test");
 await mergedBControllerFlow(db);
});
