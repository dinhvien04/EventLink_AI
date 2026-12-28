import {test} from "node:test";
import assert from "node:assert/strict";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {one} from "../../src/server/db/client.ts";
import {reserveQuota} from "../../src/server/db/session.ts";
import {createSequentialSearchQuota} from "../../src/server/db/search-quota.ts";
import {configuredLimits,LimitGate} from "../../src/server/search/limits.ts";
import {EventService} from "../../src/server/events/service.ts";
import {configuredTrust} from "../../src/server/events/extraction.ts";
import {persistCatalogEvent} from "../../src/server/db/catalog.ts";
import {createEventControllers} from "../../src/server/events/controller.ts";
import {runAutoDiscovery} from "../../src/server/auto-discovery/job.ts";
import {createAutoRetriever} from "../../src/server/auto-discovery/retrieve.ts";
import {createDiscoveryStore} from "../../src/server/db/discovery/store.ts";
import {fixtureEvent,fixturePage,FIXTURE_TIME,official} from "../events/fixtures.ts";
const at=FIXTURE_TIME,month="2026-12-01";
const expiry="2027-03-01T00:00:00.000Z";
const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org",
 EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS:JSON.stringify([{provider:"tavily",permissionRef:"fixture-only",scope:"scheduled_search",expiresAt:expiry}]),
 EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:JSON.stringify([{origin:new URL(official).origin,pathPrefix:"/event/",allowQuery:false,permissionRef:"fixture-only",scope:"scheduled_read_store_display",expiresAt:expiry}])
};
const used=async(db:SqliteWorkspace,bucket:string)=>(await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE period=? AND bucket=?",month,bucket))?.used??0;

test("monthly automatic 600 and interactive 2400 are separate atomic caps; legacy usage counted as interactive",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const auto=createSequentialSearchQuota(db,configuredLimits({}),()=>at,"automatic"),human=createSequentialSearchQuota(db,configuredLimits({}),()=>at);
 await reserveQuota(db,"retrieval:provider-month",3000,month,2998);
 await reserveQuota(db,"retrieval:provider-month:tavily",1000,month,1000);
 await reserveQuota(db,"retrieval:provider-month:exa",2000,month,1998);
 await reserveQuota(db,"retrieval:provider-month:lane:automatic",600,month,599);
 const a=await Promise.allSettled([auto.reserve("exa"),auto.reserve("exa"),human.reserve("exa"),human.reserve("exa")]);
 assert.equal(a.filter(x=>x.status==="fulfilled"&&x.value.status==="reserved").length,2);
 assert.equal(await used(db,"retrieval:provider-month:lane:automatic"),600);
 assert.equal(await used(db,"retrieval:provider-month"),3000);
 assert.equal(await used(db,"retrieval:provider-month:exa"),2000);
});

test("database-first controller reads real SQL, zero provider or source work even at quota cap; stale ticket data withheld",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const fixture=new EventService({providers:[{name:"tavily",async search(){return [{url:official,title:"fixture",snippet:"",provider:"tavily",retrievedAt:at}];}}],
  reader:async(url,budget)=>{budget.useRead();return fixturePage(fixtureEvent(),url,at);},trust:configuredTrust(env),now:()=>Date.parse(at),gate:new LimitGate(configuredLimits({}),()=>Date.parse(at))});
 const result=await fixture.searchEvents({locale:"vi"},createSequentialSearchQuota(db,configuredLimits({}),()=>at));
 assert.equal(result.events.length,1);
 await persistCatalogEvent(db,result.events[0],at);
 let now="2026-12-29T04:00:00.000Z",calls=0;
 const unavailable = new EventService({providers:[{name:"tavily",async search(){calls++;throw Error("provider offline");}},{name:"exa",async search(){calls++;throw Error("provider offline");}}],
  reader:async()=>{assert.fail("no source read");},now:()=>Date.parse(now)});
 await reserveQuota(db,"retrieval:provider-month",3000,month,2999);
 const before=await used(db,"retrieval:provider-month");
 const api=createEventControllers({db:()=>db,service:unavailable,clock:()=>now,catalogFirst:true,catalogTrust:configuredTrust(env)});
 const search=(body:unknown)=>api.search(new Request("https://fixture.example.org/api/events/search",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}));
 const response=await search({locale:"vi",city:"Hanoi",keyword:"workshop cong dong",categories:["education"]});
 assert.equal(response.status,200);const data=(await response.json()).data;
 assert.equal(data.events.length,1);assert.equal(data.persistedEventIds[0],result.events[0].id);assert.equal(data.events[0].offers[0]?.status,"UNKNOWN");
 assert.equal(data.events[0].offers[0]?.priceMax,null);assert.equal(data.freshness.stale,true);assert.equal(calls,0);assert.equal(await used(db,"retrieval:provider-month"),before);
 now="2026-12-28T04:00:00.000Z";assert.equal((await search({locale:"vi",city:"Hanoi",keyword:"workshop",dateFrom:"2027-01-10",dateTo:"2027-01-10"})).status,200);
});


test("canonical scheduled collection persists one direct event, skips duplicates, and never reads unapproved URLs",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 let calls=0,reads=0;
 const deps={providers:[{name:"tavily" as const,async search(){calls++;return [
   {url:"https://organizer.fixture.example.org/unapproved",title:"unapproved",snippet:"",retrievedAt:at,provider:"tavily" as const},
   {url:official+"/detail",title:"fixture",snippet:"",retrievedAt:at,provider:"tavily" as const}];}}],
   reader:async(url:string,budget:import("../../src/server/search/limits.ts").RequestBudget,exact?:string)=>{assert.equal(url,official+"/detail");assert.equal(exact,official+"/detail");reads++;budget.useRead();return fixturePage(fixtureEvent(),url,at);}};
 const clock=()=>at,store=createDiscoveryStore(db,env);
 await assert.rejects(runAutoDiscovery(store,createAutoRetriever(db,{},clock,deps),clock),{code:"DISCOVERY_PERMISSION_MISSING"});assert.equal(calls,0);
 const retriever=createAutoRetriever(db,env,clock,deps);
 const report=await runAutoDiscovery(store,retriever,clock);
 assert.equal(report.seeded,8);assert.equal(report.claimed,8,JSON.stringify(report));assert.equal(calls,8);assert.equal(reads,8);
 assert.equal(await used(db,"retrieval:provider-month:lane:automatic"),8);
 assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_events"))?.n,1);
 assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_event_discovery_jobs WHERE status='done'"))?.n,8);
 assert.equal((await runAutoDiscovery(store,retriever,clock)).claimed,0);assert.equal(calls,8);
});
