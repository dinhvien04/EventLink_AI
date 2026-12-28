import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { configuredLimits,LimitGate } from "../../src/server/search/limits.ts";
import { fixtureEvent,fixturePage,official,FIXTURE_TIME } from "../events/fixtures.ts";
import { createIntegratedToolRuntime,integratedToolDefinitions } from "../../src/server/db/integration.ts";
import { createWorkspaceEventGateway } from "../../src/server/db/event-gateway.ts";
import { getCatalogEvent,persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { createWatchCronHandler,runWorkspaceWatchJob } from "../../src/server/watchlist/job.ts";
import { addWatch,listNotifications,listWatches } from "../../src/server/watchlist/index.ts";
import { cleanExpiredWorkspace,deleteWorkspace,reserveQuota } from "../../src/server/db/session.ts";
import { one,type WorkspaceDb } from "../../src/server/db/client.ts";
import { fromNeon } from "../../src/server/db/neon.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture,addSession } from "./fixtures.ts";

const releaseAt="2026-12-28T04:00:00.000Z";
function services(clock:()=>string,count:{search:number;reads:number},env:Record<string,string|undefined>={}){
 return new EventService({
  now:()=>Date.parse(clock()),
  trust:configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org"}),
  gate:new LimitGate(configuredLimits(env),()=>Date.parse(clock())),
  providers:[{name:"serper",async search(){count.search++;return [{url:official,title:"Synthetic",snippet:"Synthetic fixture only.",provider:"serper",retrievedAt:clock()}];}}],
  reader:async(url,budget)=>{budget.useRead();count.reads++;return fixturePage(fixtureEvent({offers:{
    "@type":"Offer",name:"General registration",price:0,priceCurrency:"VND",availabilityStarts:releaseAt,
  }}),url,clock());}
 });
}
async function verticalSlice(db:WorkspaceDb){
 let now=FIXTURE_TIME;const clock=()=>now;const count={search:0,reads:0};
 const owner=crypto.randomUUID(),other=crypto.randomUUID();
 await addSession(db,owner,now);await addSession(db,other,now);
 try{
  const runtime=createIntegratedToolRuntime({db,ownerId:owner},services(clock,count),clock);
  assert.equal(new Set(integratedToolDefinitions.map(d=>d.function.name)).size,integratedToolDefinitions.length);
  assert.ok(runtime.definitions.some(t=>t.function.name==="search_events"));
  const found=await runtime.execute("search_events",JSON.stringify({locale:"vi",city:"Hà Nội",freeOnly:true})) as Awaited<ReturnType<ReturnType<typeof createWorkspaceEventGateway>["searchEvents"]>>;
  assert.equal(found.events.length,1);const event=found.events[0];
  assert.deepEqual(found.persistedEventIds,[event.id]);assert.equal(count.search,1);
  assert.ok(await getCatalogEvent(db,event.id,now));
  const plan=await runtime.execute("plan_event_trip",{eventId:event.id,budget:100000,currency:"VND",travelMode:"walking",travelMinutes:30,
   costs:[{label:"Travel",amount:20000,basis:"user_recorded"}]}) as {total:number};
  assert.equal(plan.total,20000);
  const proposed=await runtime.execute("monitor_ticket_release",{eventId:event.id}) as {created:boolean;requiresConsent:boolean};
  assert.equal(proposed.created,false);assert.equal(proposed.requiresConsent,true);
  assert.deepEqual(await listWatches(db,owner,now),[]);
  // A new EventService has no process-local navigation reference. Persisted URL must work.
  const cold=createIntegratedToolRuntime({db,ownerId:owner},services(clock,count),clock);
  const verified=await cold.execute("check_ticket_availability",{eventId:event.id}) as {status:string};
  assert.equal(verified.status,"UPCOMING_RELEASE");
  await assert.rejects(cold.execute("check_ticket_availability",{eventId:event.id,officialUrl:"https://other.fixture.example.org/event"}),/does not match/);
  await assert.rejects(cold.execute("get_watchlist",{ownerId:other}),/Unexpected tool argument/);
  await addWatch(db,owner,{eventId:event.id,consent:true},now);
  assert.equal((await cold.execute("get_watchlist",{}) as {watches:unknown[]}).watches.length,1);
  assert.equal((await createIntegratedToolRuntime({db,ownerId:other},services(clock,count),clock).execute("get_watchlist",{}) as {watches:unknown[]}).watches.length,0);
  // Direct cron hook uses B's real service with a fresh cache every invocation.
  const first=await runWorkspaceWatchJob(db,services(clock,count),clock);
  assert.equal(first.skipped,false);if(first.skipped)throw Error("scheduler unexpectedly skipped");
  assert.equal(first.checked,1);
  assert.equal((await runWorkspaceWatchJob(db,services(clock,count),clock)).skipped,true);
  assert.deepEqual(await listNotifications(db,owner),[]);
  now=releaseAt;
  const due=await runWorkspaceWatchJob(db,services(clock,count),clock);
  assert.equal(due.skipped,false);if(due.skipped)throw Error("scheduler unexpectedly skipped");
  assert.equal(due.checked,1);
  const alerts=await listNotifications(db,owner);
  assert.equal(alerts.length,2);assert.ok(alerts.every(a=>a.channel==="in_app"&&a.deliveryStatus==="stored"));
  assert.deepEqual(await listNotifications(db,other),[]);
  assert.equal(count.search,1,"cron must not consume search credits");
 }finally{
  await deleteWorkspace(db,owner);await deleteWorkspace(db,other);
  await cleanExpiredWorkspace(db,now);
 }
}
test("integrated B/C runtime: discovery persists, cold start verification, consent, planner and cron inbox",async()=>{
 const db=new SqliteWorkspace();try{await verticalSlice(db);}finally{db.close();}
});
const liveFile=process.env.EVENTLINK_NEON_TEST_URL_FILE;
test("live disposable Neon branch: integrated gateway, quota and cron job",{skip:!liveFile,timeout:120_000},async()=>{
 const db=fromNeon(readFileSync(liveFile!,"utf8").trim());
 assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-schema-test");
 await verticalSlice(db);
 // Weighted reservations are atomic even under contention and cannot exceed cap.
 const bucket="weighted-"+crypto.randomUUID();
 const results=await Promise.all(Array.from({length:5},()=>reserveQuota(db,bucket,7,FIXTURE_TIME,3)));
 assert.equal(results.filter(Boolean).length,2);
 assert.equal((await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE bucket=?",bucket))?.used,6);
});
test("gateway monthly and daily provider cap survives maintenance and independent B instances",async()=>{
 const db=new SqliteWorkspace();let now="2026-12-10T02:00:00.000Z";const clock=()=>now,count={search:0,reads:0};
 const env={EVENTLINK_PROVIDER_CALLS_PER_DAY:"6",EVENTLINK_PROVIDER_CALLS_PER_MONTH:"6"};
 try{
  const gateway=()=>createWorkspaceEventGateway(db,services(clock,count,env),clock);
  await gateway().searchEvents({locale:"vi",keyword:"uncached one"});await gateway().searchEvents({locale:"vi",keyword:"uncached two"});
  await assert.rejects(gateway().searchEvents({locale:"vi",keyword:"uncached three"}),/budget exhausted/);
  assert.equal(count.search,2);
  assert.equal((await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE bucket=?","retrieval:provider-month"))?.used,6);
  now="2026-12-15T02:00:00.000Z";await cleanExpiredWorkspace(db,now);
  await assert.rejects(gateway().searchEvents({locale:"vi",keyword:"uncached three"}),/budget exhausted/);
  assert.equal(count.search,2);
  now="2027-01-01T02:00:00.000Z";await cleanExpiredWorkspace(db,now);
  await gateway().searchEvents({locale:"vi",keyword:"uncached four"});assert.equal(count.search,3);
  assert.equal(await reserveQuota(db,"zero",2,now,3),false);
  assert.equal(await reserveQuota(db,"zero",2,now,0),false);
 }finally{db.close();}
});
test("source-operation quota defers cron without calling B; no official source cannot be watched",async()=>{
 const db=new SqliteWorkspace(),count={search:0,reads:0};const clock=()=>FIXTURE_TIME;
 await addSession(db,"owner",FIXTURE_TIME);
 try{
  await persistCatalogEvent(db,eventFixture({id:"no-source",at:FIXTURE_TIME,sourceType:"secondary"}),FIXTURE_TIME);
  await assert.rejects(addWatch(db,"owner",{eventId:"no-source",consent:true},FIXTURE_TIME),/official event source/);
  const gateway=createWorkspaceEventGateway(db,services(clock,count),clock);
  const found=await gateway.searchEvents({locale:"vi",city:"Hà Nội"});const event=found.events[0];
  await addWatch(db,"owner",{eventId:event.id,consent:true},FIXTURE_TIME);
  assert.equal(await reserveQuota(db,"retrieval:source-operations",80,FIXTURE_TIME,79),true);
  const before=count.reads;
  const report=await runWorkspaceWatchJob(db,services(clock,count),clock);
  assert.equal(report.skipped,false);if(report.skipped)throw Error("unexpected");
  assert.equal(report.deferred,1);assert.equal(report.quotaExhausted,true);assert.equal(report.checked,0);
  assert.equal(count.reads,before);assert.deepEqual(await listNotifications(db,"owner"),[]);
 }finally{db.close();}
});
test("cron HTTP authentication rejects malformed requests before DB access, returns aggregates and no cookie",async()=>{
 const db=new SqliteWorkspace();let dbCalls=0,jobCalls=0,enabled=false;const secret="fixture-only-32-character-test-secret";
 const handler=createWatchCronHandler({db:()=>{dbCalls++;return db;},run:async()=>{jobCalls++;return {checked:0,skipped:false};},
  env:()=>({WATCH_CRON_ENABLED:enabled?"1":"0",CRON_SECRET:secret})});
 const request=(header?:string,method="GET")=>new Request("https://example.test/api/watchlist/cron?secret=ignored",{method,headers:header?{authorization:header}:{}});
 try{
  assert.equal((await handler(request("Bearer "+secret))).status,503);enabled=true;
  assert.equal((await handler(request())).status,401);
  assert.equal((await handler(request("Bearer wrong"))).status,401);
  assert.equal((await handler(request("Bearer "+secret,"POST"))).status,405);
  assert.equal(dbCalls,0);assert.equal(jobCalls,0);
  const ok=await handler(request("Bearer "+secret));assert.equal(ok.status,200);
  assert.equal(ok.headers.get("cache-control"),"no-store");assert.equal(ok.headers.get("set-cookie"),null);
  assert.deepEqual((await ok.json()).data,{checked:0,skipped:false});
  assert.equal(dbCalls,1);assert.equal(jobCalls,1);
 }finally{db.close();}
});
test("integrated runtime fails closed without DB and caps per-request tool calls",async()=>{
 const runtime=createIntegratedToolRuntime({db:null});
 await assert.rejects(runtime.execute("search_events",{locale:"vi"}),/budget storage unavailable/);
 const args={currency:"VND",budget:10,travelMode:"walking",costs:[{label:"Ticket",amount:0,basis:"user_recorded"},{label:"Travel",amount:0,basis:"user_recorded"}],travelMinutes:0};
 for(let i=0;i<7;i++)await runtime.execute("calculate_budget",args);
 await assert.rejects(runtime.execute("calculate_budget",args),/tool-call budget/);
});

test("partial catalog storage is explicit and lost corroborating references fail closed after cold start",async()=>{
 const db=new SqliteWorkspace(),count={search:0,reads:0};const clock=()=>FIXTURE_TIME;
 try{
  const gateway=createWorkspaceEventGateway(db,services(clock,count),clock);
  const found=await gateway.searchEvents({locale:"vi",city:"Hà Nội"});const event=found.events[0];
  const evidence=event.evidence.find(e=>e.claim==="ticket_status")!;
  assert.ok(evidence);
  await persistCatalogEvent(db,{...event,evidence:[...event.evidence,{...evidence,id:"related-seller-fixture",url:"https://seller.fixture.example.org/event",sourceType:"authorized_seller"}]},FIXTURE_TIME);
  const cold=createWorkspaceEventGateway(db,services(clock,count),clock);
  const result=await cold.verifyTicketAvailability({eventId:event.id});
  assert.equal(result.status,"UNKNOWN");
  assert.ok(result.warnings.some(w=>["PERSISTED_CORROBORATION_NOT_REFRESHED","CORROBORATION_CONTEXT_INVALID","CORROBORATION_SOURCES_INVALID"].includes(w)));
  // A successful search must not be presented as a successful catalog save.
  assert.equal(await reserveQuota(db,"catalog-ingest",200,FIXTURE_TIME,198),true);
  const incomplete=await cold.searchEvents({locale:"vi",city:"Hà Nội",keyword:"uncached event query"});
  assert.equal(incomplete.events.length,1);assert.deepEqual(incomplete.persistedEventIds,[]);
  assert.ok(incomplete.warnings.includes("CATALOG_PERSISTENCE_INCOMPLETE"));
 }finally{db.close();}
});
