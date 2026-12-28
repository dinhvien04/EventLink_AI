import {test} from "node:test";
import assert from "node:assert/strict";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {one,sql} from "../../src/server/db/client.ts";
import {reserveQuota} from "../../src/server/db/session.ts";
import {createSequentialSearchQuota} from "../../src/server/db/search-quota.ts";
import {configuredLimits,LimitGate} from "../../src/server/search/limits.ts";
import {EventService} from "../../src/server/events/service.ts";
import {configuredTrust} from "../../src/server/events/extraction.ts";
import {persistCatalogEvent} from "../../src/server/db/catalog.ts";
import {createEventControllers} from "../../src/server/events/controller.ts";
import {DAILY_CATEGORIES,createDailyDiscoveryHandler,runDailyEventDiscovery} from "../../src/server/db/discovery/job.ts";
import {fixtureEvent,fixturePage,FIXTURE_TIME,official} from "../events/fixtures.ts";
const at=FIXTURE_TIME,month="2026-12-01";
const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org",EVENTLINK_EVENT_COLLECTION_PERMISSIONS:JSON.stringify([
 {sourceId:"fixture",sourceUrl:official,kind:"event",detailUrls:[],permissionRef:"fixture-only",scope:"scheduled_read_store_display_notify",expiresAt:"2027-03-01T00:00:00.000Z"}
])};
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
 const api=createEventControllers({db:()=>db,service:unavailable,clock:()=>now});
 const search=(body:unknown)=>api.search(new Request("https://fixture.example.org/api/events/search",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}));
 const response=await search({locale:"vi",city:"Hanoi",keyword:"workshop cong dong",categories:["education"]});
 assert.equal(response.status,200);const data=(await response.json()).data;
 assert.equal(data.events.length,1);assert.equal(data.persistedEventIds[0],result.events[0].id);assert.equal(data.events[0].offers[0]?.status,"UNKNOWN");
 assert.equal(data.events[0].offers[0]?.priceMax,null);assert.equal(data.freshness.stale,true);assert.equal(calls,0);assert.equal(await used(db,"retrieval:provider-month"),before);
 now="2026-12-28T04:00:00.000Z";assert.equal((await search({locale:"vi",city:"Hanoi",keyword:"workshop",dateFrom:"2027-01-10",dateTo:"2027-01-10"})).status,200);
});

test("scheduled collection only reads exact approved direct URLs and creates one durable job per category",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 let calls=0,reads=0;
 const other="https://organizer.fixture.example.org/unapproved";
 const service=new EventService({providers:[{name:"tavily",async search(){calls++;return [
   {url:other,title:"unapproved",snippet:"",retrievedAt:at,provider:"tavily"},
   {url:official,title:"fixture",snippet:"",retrievedAt:at,provider:"tavily"}];}}],
  trust:configuredTrust(env),reader:async(url,budget,exact)=>{assert.equal(url,official);assert.equal(exact,official);reads++;budget.useRead();return fixturePage(fixtureEvent(),url,at);},
  gate:new LimitGate(configuredLimits({}),()=>Date.parse(at)),now:()=>Date.parse(at)});
 const blocked=await runDailyEventDiscovery(db,service,{now:()=>at,env:{}});assert.equal(blocked.claimed,0);assert.equal(calls,0);
 const report=await runDailyEventDiscovery(db,service,{now:()=>at,env});
 assert.equal(report.claimed,6,JSON.stringify(report));assert.equal(report.saved,1,JSON.stringify(report));assert.equal(calls,6);assert.equal(reads,6);
 assert.equal(await used(db,"retrieval:provider-month:lane:automatic"),6);
 assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_events"))?.n,1);
 assert.deepEqual((await db.query<{category:string}>(sql("SELECT category FROM workspace_event_discovery_jobs ORDER BY category"))).rows.map(x=>x.category),[...DAILY_CATEGORIES].sort());
 const repeat=await runDailyEventDiscovery(db,service,{now:()=>at,env});assert.equal(repeat.claimed,0);assert.equal(calls,6);
});

test("disabled and unauthorized cron do not allocate storage; expired leased jobs and retries are durable",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 let opened=0;const secret="fixture-only-secret-32-characters-not-prod";
 const handler=createDailyDiscoveryHandler({db:()=>{opened++;return db;},env:()=>({CRON_SECRET:secret})});
 assert.equal((await handler(new Request("https://fixture.example.org/api/events/cron"))).status,503);
 assert.equal(opened,0);
 const enabled=createDailyDiscoveryHandler({db:()=>{opened++;return db;},env:()=>({...env,CRON_SECRET:secret,EVENTLINK_VN_DISCOVERY_ENABLED:"1"})});
 assert.equal((await enabled(new Request("https://fixture.example.org/api/events/cron"))).status,401);assert.equal(opened,0);
 const service=new EventService({providers:[{name:"tavily",async search(){throw Error("temporary");}}],trust:configuredTrust(env),now:()=>Date.parse(at),gate:new LimitGate(configuredLimits({}),()=>Date.parse(at))});
 const first=await runDailyEventDiscovery(db,service,{env,now:()=>at,maxClaims:1});
 assert.equal(first.claimed,1);assert.equal(first.pending,6);
 const job=await one<{local_day:string;category:string;status:string;attempts:number}>(db,"SELECT local_day,category,status,attempts FROM workspace_event_discovery_jobs WHERE attempts=1");
 assert.equal(job?.status,"pending");
 await db.query(sql("UPDATE workspace_event_discovery_jobs SET status='leased',lease_token='crash',lease_until=?,attempts=3 WHERE local_day=? AND category=?",at,job!.local_day,job!.category));
 const later="2026-12-28T02:10:01.000Z";
 const sweep=await runDailyEventDiscovery(db,service,{env,now:()=>later,maxClaims:0});
 assert.equal(sweep.dead,1);
 assert.equal((await one<{status:string}>(db,"SELECT status FROM workspace_event_discovery_jobs WHERE local_day=? AND category=?",job!.local_day,job!.category))?.status,"dead");
});
