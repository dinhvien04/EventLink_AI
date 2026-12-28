import assert from "node:assert/strict";
import { test } from "node:test";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import { createAutoRetriever } from "../../src/server/auto-discovery/retrieve.ts";
import { discoveryPlan,vietnamSchedule } from "../../src/server/auto-discovery/plan.ts";
import { discoveryPermissions } from "../../src/server/auto-discovery/permissions.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { reserveQuota } from "../../src/server/db/session.ts";
import { one } from "../../src/server/db/client.ts";
import { FIXTURE_TIME,fixtureEvent,fixturePage } from "./fixtures.ts";
import type { SearchHit,SearchProvider } from "../../src/server/search/types.ts";

// All sources and credentials in these tests are SYNTHETIC; no live API.
const origin="https://organizer.fixture.example.org",url=origin+"/event/concert",other=origin+"/event/workshop",
 expiry="2027-02-01T00:00:00.000Z",task=discoveryPlan("2026-12-28")[0],clock=()=>FIXTURE_TIME;
const env={
 EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org",
 EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS:JSON.stringify(["tavily","exa"].map(provider=>({provider,permissionRef:"SYNTHETIC_PROVIDER",scope:"scheduled_search",expiresAt:expiry}))),
 EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:JSON.stringify([{origin,pathPrefix:"/event/",allowQuery:false,permissionRef:"SYNTHETIC_SOURCE",scope:"scheduled_read_store_display",expiresAt:expiry}]),
};
const hit=(url:string,provider:"tavily"|"exa"="tavily"):SearchHit=>({url,title:"SYNTHETIC search lead",snippet:"Not proof of ticket availability",provider,retrievedAt:FIXTURE_TIME});
const count=async(db:SqliteWorkspace,bucket:string)=>(await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE bucket=? AND period=?",bucket,"2026-12-01"))?.used??0;

test("06:00 Vietnam equals 23:00 UTC previous day, eight deterministic shards with nationwide and rotating local coverage",()=>{
 const before=vietnamSchedule("2026-12-27T22:59:59.000Z"),after=vietnamSchedule("2026-12-27T23:00:00.000Z");
 assert.equal(before.due,false);assert.equal(after.due,true);assert.equal(after.day,"2026-12-28");
 assert.equal(after.expiresAt,"2026-12-28T23:00:00.000Z");
 assert.equal(discoveryPlan(after.day).length,8);
 assert.deepEqual(discoveryPlan(after.day),discoveryPlan(after.day));
 assert.notEqual(discoveryPlan("2026-12-29")[5].query.query,discoveryPlan(after.day)[5].query.query);
 assert.ok(discoveryPlan(after.day).every(t=>t.query.country==="VN"));
});

test("grant boundaries: exact host/path, source must be reviewed and rights current, deny sensitive/encoded paths and query",()=>{
 const p=discoveryPermissions(env,configuredTrust(env));
 assert.ok(p.source(url,FIXTURE_TIME));
 for(const u of [origin+"/events/concert",origin+"/event/%2Fsecret",origin+"/event/a?x=1",origin+"/event/a?token=secret","https://untrusted.fixture.example.org/event/a","http://organizer.fixture.example.org/event/a"])
   assert.equal(p.source(u,FIXTURE_TIME),null,u);
 assert.equal(p.source(url,expiry),null);
 assert.equal(discoveryPermissions({...env,EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:"broken"},configuredTrust(env)).ready(FIXTURE_TIME),false);
});

test("provider results only lead to granted direct Vietnam event pages; classify, normalize, dedupe, no inventory",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const calls:string[]=[],reads:string[]=[];
 const duplicates=origin+"/event/concert-duplicate",foreign=origin+"/event/foreign";
 const providers:SearchProvider[]=[{name:"exa",async search(){assert.fail("premature Exa");}},{name:"tavily",async search(q){calls.push(q.query);return [
  hit("https://untrusted.fixture.example.org/event/nope"),hit(origin+"/not-granted/page"),hit(url),hit(duplicates),hit(other),hit(foreign),
 ];}}];
 const retriever=createAutoRetriever(db,env,clock,{providers,reader:async(u,budget,required)=>{
  assert.equal(u,required);budget.useRead();reads.push(u);
  if(u===foreign)return fixturePage(fixtureEvent({name:"SYNTHETIC foreign workshop",location:{name:"Venue",address:{addressLocality:"London",addressCountry:"GB"}}}),u);
  if(u===other)return fixturePage(fixtureEvent(),u);
  return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC concert",performer:{name:"SYNTHETIC artist"}}),u);
 }});
 const result=await retriever.retrieve(task);
 assert.equal(calls.length,1);
 assert.equal(result.observations.length,2);
 assert.ok(result.observations.some(o=>o.event.category==="concert"));
 assert.ok(result.observations.some(o=>o.event.category==="education"));
 assert.ok(result.observations.every(o=>o.event.officialUrl&&o.event.offers.length===0&&o.permissions.length>0&&o.event.evidence.every(e=>!e.claim.startsWith("ticket_"))));
 assert.ok(!reads.some(u=>u.includes("untrusted")||u.includes("not-granted")));
 assert.equal(await count(db,"retrieval:provider-month:lane:automatic"),1);
 assert.equal(await count(db,"retrieval:provider-month"),1);
});

test("missing permissions fail before provider/source network, quota at 600 rejects without calls",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const providers:SearchProvider[]=[{name:"tavily",async search(){assert.fail("network not authorized");}}];
 const deps={providers,reader:async()=>{throw Error("reader must not run");}};
 await assert.rejects(createAutoRetriever(db,{...env,EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:""},clock,deps).retrieve(task),{code:"DISCOVERY_PERMISSION_MISSING"});
 assert.equal(await count(db,"retrieval:provider-month:lane:automatic"),0);
 await reserveQuota(db,"retrieval:provider-month:lane:automatic",600,"2026-12-01",600);
 await assert.rejects(createAutoRetriever(db,env,clock,deps).retrieve(task),{code:"AUTO_DISCOVERY_QUOTA_EXCEEDED"});
 assert.equal(await count(db,"retrieval:provider-month"),0);
});

test("approved search result list cannot grant itself permission; only exact granted detail may be read",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const reads:string[]=[];
 const list=origin+"/event/list",detail=origin+"/event/detail";
 const retriever=createAutoRetriever(db,env,clock,{
  providers:[{name:"tavily",async search(){return [hit(list)];}}],
  reader:async(u,budget,required)=>{
   budget.useRead();reads.push(u);assert.equal(u,required);
   if(u===list)return fixturePage({"@type":"ItemList",itemListElement:[
    {"@type":"MusicEvent",name:"SYNTHETIC inline",url:detail,startDate:"2027-01-10"},
    {"@type":"MusicEvent",url:origin+"/checkout/secret"},
   ]},u);
   return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC detail"}),u);
  },
 });
 const result=await retriever.retrieve(task);
 assert.deepEqual(reads,[list,detail]);assert.equal(result.observations.length,1);
 assert.equal(result.observations[0].event.officialUrl,detail);
});

test("Tavily credit refusal falls back to Exa, both attempts count to automatic and global monthly caps",async t=>{
 const {RetrievalError}=await import("../../src/server/search/types.ts");
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 const r=createAutoRetriever(db,env,clock,{providers:[
  {name:"tavily",async search(){calls.push("tavily");throw new RetrievalError("QUOTA");}},
  {name:"exa",async search(){calls.push("exa");return [hit(url,"exa")];}},
 ],reader:async(u,budget)=>{budget.useRead();return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC real fixture"}),u);}});
 assert.equal((await r.retrieve(task)).observations.length,1);
 assert.deepEqual(calls,["tavily","exa"]);
 assert.equal(await count(db,"retrieval:provider-month:lane:automatic"),2);
 assert.equal(await count(db,"retrieval:provider-month"),2);
});

test("narrower source permission denial cannot be overridden by broader grant",()=>{
 const expanded={...env,EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:JSON.stringify([
  {origin,pathPrefix:"/",allowQuery:true,permissionRef:"SYNTHETIC_BROAD",scope:"scheduled_read_store_display",expiresAt:expiry},
  {origin,pathPrefix:"/event/",allowQuery:false,permissionRef:"SYNTHETIC_NARROW",scope:"scheduled_read_store_display",expiresAt:expiry},
 ])};
 const p=discoveryPermissions(expanded,configuredTrust(expanded));
 assert.equal(p.source(url+"?id=1",FIXTURE_TIME),null);
 assert.equal(p.source(url,FIXTURE_TIME)?.permissionRef,"SYNTHETIC_NARROW");
});
