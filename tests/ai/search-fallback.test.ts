import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { pricedConcert } from "../../src/server/ai/constraints.ts";
import { reliableRuntime } from "../../src/server/ai/reliability/runtime.ts";
import { createAssistantController } from "../../src/server/ai/controller.ts";
import { createWorkspaceEventGateway } from "../../src/server/db/event-gateway.ts";
import { catalogEventStatements } from "../../src/server/db/catalog.ts";
import { sql, WorkspaceError } from "../../src/server/db/client.ts";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { tavilyAdapter } from "../../src/server/search/providers.ts";
import { RetrievalError, type SearchProvider } from "../../src/server/search/types.ts";
import { fixtureEvent, fixturePage, official } from "../events/fixtures.ts";
import { eventFixture,T0 } from "../workspace/fixtures.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import type { SearchEventsRequest } from "../../src/contracts/eventlink.ts";

const text="Tìm concert ở Hà Nội dưới 500k";
const query:SearchEventsRequest={locale:"vi",categories:["concert"],city:"Hà Nội",maxBudget:499999};
const trust=configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"workspace.fixture.example.org,organizer.fixture.example.org"});
const hit=(url=official)=>({url,title:"Synthetic concert",snippet:"fixture",provider:"tavily" as const,retrievedAt:T0});
const page=(price:number|string,url=official,ccy="VND")=>fixturePage(fixtureEvent({
  "@type":"MusicEvent",name:"Fixture concert",offers:{"@type":"Offer",name:"GA",price,priceCurrency:ccy},
}),url,T0);
function setup(t:TestContext,provider?:SearchProvider) {
  const db=new SqliteWorkspace();t.after(()=>db.close());
  const counts={primary:0,secondary:0,reads:0};
  const service=new EventService({now:()=>Date.parse(T0),trust,providers:[
    {name:"exa",async search(){counts.secondary++;return [hit()];}},
    provider??{name:"tavily",async search(){counts.primary++;return [hit()];}},
  ], reader:async url=>{counts.reads++;return page(450000,url);}});
  const gateway=(catalogFirst=true)=>createWorkspaceEventGateway(db,service,()=>T0,{catalogFirst,catalogTrust:trust});
  const runtime=reliableRuntime(db,"test",{message:text,history:[],constraints:query},new AbortController().signal,service,()=>T0);
  return {db,service,gateway,runtime,counts};
}
async function seed(db:SqliteWorkspace,price=200000) {
  const event={...eventFixture({price}),category:"concert" as const};
  event.evidence.push({...event.evidence[0],id:"identity",claim:"event_identity"});
  await db.batch(catalogEventStatements(event,T0));
  return event;
}
for(const [message,cap] of [[text,499999],["Concert Hà Nội dưới 500.000 đ",499999],
  ["Find concerts in Hanoi under 500k",499999],["Concert ở Huế tối đa 230 nghìn",230000],
  ["concert ở hà nội miễn phí",0],["concert miễn phí ở Hà Nội",0]] as const)
  test("deterministic price intent "+message,()=>{
    const q=pricedConcert({message,history:[]});
    assert.deepEqual(q?.categories,["concert"]);
    assert.equal(q?.freeOnly?0:q?.maxBudget,cap);
  });
test("preset keeps stricter explicit budget, date and accessibility",()=>{
  const constraints={...query,maxBudget:100000,dateFrom:"2027-01-01",accessibilityPreferences:["wheelchair"]};
  const q=pricedConcert({message:text,history:[],constraints});
  assert.equal(q?.maxBudget,100000);
  assert.deepEqual(q?.accessibilityPreferences,constraints.accessibilityPreferences);
  assert.equal(q?.dateFrom,constraints.dateFrom);
});
test("partial matches cannot discard venue or performer qualifiers",()=>{
  for(const message of ["Tìm concert Sơn Tùng ở Hà Nội dưới 500k",text+" vé đứng",text+" cho 3 người"])
    assert.equal(pricedConcert({message,history:[]}),undefined);
});
test("production query goes through the gateway without model substitutions",async t=>{
  const {db,service}=setup(t);
  const spy=t.mock.method(service,"searchEvents",async(q:SearchEventsRequest)=>{
    assert.equal(q.maxBudget,499999);assert.equal(q.city,"Hà Nội");
    assert.deepEqual(q.categories,["concert"]);
    return {events:[],evidence:[],warnings:["NO_VERIFIABLE_EVENT_FOUND"],freshness:{checkedAt:null,stale:true}};
  });
  let turns=0;
  const post=createAssistantController(()=>db,()=>async()=>{turns++;return {calls:[]};},service);
  const res=await post(new Request("https://fixture.example.org/api/assistant",{method:"POST",
    headers:{"content-type":"application/json"},body:JSON.stringify({message:text,history:[]})}));
  const {data}=await res.json();
  assert.equal(spy.mock.callCount(),1);assert.equal(turns,0);
  assert.ok(data.warnings.includes("NO_VERIFIABLE_EVENT_FOUND"));
  assert.deepEqual(data.events,[]);
});
test("persisted match avoids provider and does not assert inventory",async t=>{
  const {db,gateway,counts}=setup(t);
  const original=await seed(db);
  const result=await gateway().searchEvents(query);
  assert.equal(result.events[0].id,original.id);
  assert.equal(result.events[0].offers[0].status,"UNKNOWN");
  assert.equal(counts.primary,0);
});
test("catalog miss falls back to fresh sourced concert and preserves price",async t=>{
  const {gateway,counts}=setup(t);
  const result=await gateway().searchEvents(query);
  assert.equal(result.events[0].offers[0].priceMax,450000);
  assert.equal(result.events[0].offers[0].status,"UNKNOWN");
  assert.equal(counts.secondary,0);
});
test("catalog SQL fails but durable quota and provider still work",async t=>{
  const {db,gateway,counts}=setup(t);
  db.sqlite.exec("DROP TABLE workspace_concert_meta");
  const r=await gateway().searchEvents({...query,keyword:"fixture"});
  assert.ok(r.warnings.includes("CATALOG_UNAVAILABLE"));
  assert.equal(r.events.length,1);assert.equal(counts.primary,1);
});
test("quota storage failure after catalog failure cannot authorize a provider",async t=>{
  const {db,gateway,counts}=setup(t);
  db.sqlite.exec("DROP TABLE workspace_concert_meta;DROP TABLE workspace_quota");
  await assert.rejects(gateway().searchEvents({...query,keyword:"fixture"}));
  assert.deepEqual(counts,{primary:0,secondary:0,reads:0});
});
test("explicit catalog tool 503 names failing tool, fallback retains filter",async t=>{
  const {db,runtime,counts}=setup(t);
  const warn=t.mock.method(console,"warn",()=>{});
  db.sqlite.exec("DROP TABLE workspace_concert_meta");
  const result=await runtime.execute("search_concert_catalog",{city:"Hà Nội"}) as {events:unknown[]};
  assert.equal(result.events.length,1);
  const meta=warn.mock.calls[0].arguments[1];
  assert.equal(meta.tool,"search_concert_catalog");assert.equal(meta.errorCode,"CATALOG_UNAVAILABLE");
  assert.equal(meta.fallbackUsed,true);assert.equal(meta.status,503);
  assert.equal(counts.primary,1);
});
test("snapshot outside cap triggers a bounded fallback",async t=>{
  const {db,runtime,counts}=setup(t);
  await seed(db,500000);
  const result=await runtime.execute("search_concert_catalog",{city:"Hà Nội"}) as {events:{id:string}[]};
  assert.equal(result.events.length,1);
  assert.notEqual(result.events[0].id,"event-fixture");assert.equal(counts.primary,1);
});
test("warm provider and page caches avoid repeat external requests",async t=>{
  const {gateway,counts}=setup(t);
  await gateway(false).searchEvents(query);
  await gateway(false).searchEvents(query);
  assert.deepEqual(counts,{primary:1,secondary:0,reads:1});
});
test("catalog disabled still requires live quota and ignores a saved match",async t=>{
  const {db,gateway,counts}=setup(t);
  await seed(db);
  assert.equal((await gateway(false).searchEvents(query)).events[0].offers[0].priceMin,450000);
  assert.equal(counts.primary,1);
});
for(const [label,reply,reason] of [
  ["timeout",async()=>{throw new DOMException("private","TimeoutError");},"TIMEOUT"],
  ["429",async()=>new Response("private",{status:429}),"RATE_LIMITED"],
  ["malformed",async()=>new Response("{"),"PROVIDER_UNAVAILABLE"],
  ["wrong shape",async()=>Response.json({results:{}}),"PROVIDER_UNAVAILABLE"],
  ["unavailable",async()=>new Response("private",{status:503}),"PROVIDER_UNAVAILABLE"],
  ["no hits",async()=>Response.json({results:[]}),"EMPTY_RESULT"],
] as const) test("Tavily "+label+" does not unlock Exa",async t=>{
  let calls=0;
  const {runtime,counts}=setup(t,tavilyAdapter("fixture",async()=>{calls++;return reply();}));
  const r=await runtime.search(query);
  assert.deepEqual(r.events,[]);assert.ok(r.warnings.includes(reason),r.warnings.join(","));
  assert.equal(counts.secondary,0);assert.equal(calls,1);
});
test("verified exhaustion permits one Exa request",async t=>{
  const {gateway,counts}=setup(t);
  await gateway(false).searchEvents(query); // one primary credit
  const {db,gateway:second,counts:secondary}=setup(t);
  await db.query(sql("INSERT INTO workspace_quota(bucket,period,used) VALUES(?,?,?)","retrieval:provider-month:tavily","2026-12-01",1000));
  const r=await second(false).searchEvents(query);
  assert.equal(r.events.length,1);
  assert.equal(counts.primary,1);assert.equal(secondary.primary,0);assert.equal(secondary.secondary,1);
});
test("global exhaustion returns valid empty search without spending",async t=>{
  const {db,runtime,counts}=setup(t);
  await db.query(sql("INSERT INTO workspace_quota(bucket,period,used) VALUES(?,?,?)","retrieval:provider-month","2026-12-01",3000));
  const r=await runtime.search(query);
  assert.ok(r.warnings.includes("RATE_LIMITED"));assert.deepEqual(r.events,[]);
  assert.equal(counts.primary+counts.secondary,0);
});
test("cancellation during catalog query stops before new spend",async t=>{
  const {db,gateway,counts}=setup(t);
  const abort=new AbortController();
  const original=db.query.bind(db);
  t.mock.method(db,"query",async(s:Parameters<typeof original>[0])=>{abort.abort();return original(s);});
  await assert.rejects(gateway().searchEvents(query,abort.signal),{code:"TIMEOUT"});
  assert.equal(counts.primary,0);
});
test("catalog validation and 429 do not start a paid fallback",async t=>{
  const {db,gateway,counts}=setup(t);
  t.mock.method(db,"query",async()=>{throw new WorkspaceError("QUOTA_EXCEEDED","quota",429);});
  await assert.rejects(gateway().searchEvents(query),{status:429});
  assert.equal(counts.primary,0);
});

test("ten indexed hits and twenty denied reads are not ten extracted facts",async t=>{
  const {db}=setup(t);
  const info=t.mock.method(console,"info",()=>{});
  const service=new EventService({trust,now:()=>Date.parse(T0),providers:[{name:"tavily",async search(){
    return Array.from({length:10},(_,i)=>hit(official+"/"+i));
  }}],reader:async(url,budget)=>{
    budget.useRead();budget.useRead();
    throw new RetrievalError(url.endsWith("0")?"UNAVAILABLE":"BLOCKED_SOURCE");
  }});
  const r=await createWorkspaceEventGateway(db,service,()=>T0,{catalogFirst:false}).searchEvents(query);
  assert.deepEqual(r.events,[]);assert.equal(r.discoveryLeads?.length??0,0);
  for(const w of ["SOURCE_UNAVAILABLE","SOURCE_BLOCKED_SOURCE","NO_VERIFIABLE_EVENT_FOUND"])assert.ok(r.warnings.includes(w));
  const stats=info.mock.calls.find(c=>c.arguments[0]==="event_discovery")!.arguments[1];
  assert.equal(stats.hits,10);assert.equal(stats.httpReads,20);assert.equal(stats.checks.pages,0);
  assert.equal(stats.extracted,0);assert.doesNotMatch(JSON.stringify(stats),/fixture|https|Hà Nội/);
});

for(const [label,transform,want] of [
  ["JSON-LD charset and lowercase vnd",(body:string)=>body.replace("ld+json","ld+json; charset=UTF-8").replace("VND","vnd"),1],
  ["unrelated data-type attribute",(body:string)=>body.replace("script type=","script data-type="),0],
  ["malformed JSON-LD",(body:string)=>body.replace("{","{!"),0],
  ["past concert",(body:string)=>body.replaceAll("2027-01-10","2026-12-20"),0],
  ["different city",(body:string)=>body.replace("Hà Nội","Huế"),0],
  ["untrusted currency",(body:string)=>body.replace("VND","USD"),0],
  ["budget equality excluded",(body:string)=>body.replace("450000","500000"),0],
  ["unknown price",(body:string)=>body.replace("450000","null"),0],
  ["listing cannot establish a ticket price",(body:string)=>body.replace('"name":"Fixture concert"','"name":"Fixture concert","url":"/events/detail"'),0],
] as const) test("sourced concert filtering · "+label,async t=>{
  const {db}=setup(t);
  const service=new EventService({trust,now:()=>Date.parse(T0),providers:[{name:"tavily",async search(){return [hit()];}}],
    reader:async (url)=>{if(url!==official)throw new RetrievalError("BLOCKED_SOURCE");
      const result=page(450000);return {...result,content:transform(result.content)};}});
  const r=await createWorkspaceEventGateway(db,service,()=>T0,{catalogFirst:false}).searchEvents(query);
  assert.equal(r.events.length,want);
  if(want){
    assert.equal(r.events[0].startsAt,"2027-01-10T03:00:00.000Z");
    assert.equal(r.events[0].offers[0].currency,"VND");
    assert.equal(r.events[0].venue,"Synthetic hall");
  }else assert.deepEqual(r.persistedEventIds,[]);
});
test("free-only lookup does not relax on fallback",async t=>{
  const {runtime}=setup(t);
  const result=await runtime.search({...query,freeOnly:true});
  assert.deepEqual(result.events,[]);
  assert.ok(result.warnings.includes("NO_VERIFIABLE_EVENT_FOUND"));
});

test("unconfigured providers return explicit unavailability without claiming absence",async t=>{
  const {db}=setup(t);
  const service=new EventService({trust,providers:[],reader:async()=>{throw Error("unexpected read");}});
  const r=await reliableRuntime(db,"test",{history:[],message:text},new AbortController().signal,service,()=>T0).search(query);
  assert.deepEqual(r.events,[]);
  assert.ok(r.warnings.includes("PROVIDER_UNAVAILABLE"));
  assert.ok(r.warnings.includes("NO_SEARCH_PROVIDER_CONFIGURED"));
});
test("storage outage at the reservation boundary never reaches either provider",async t=>{
  const {runtime,counts,db}=setup(t);
  db.sqlite.exec("DROP TABLE workspace_quota");
  const result=await runtime.search(query);
  assert.ok(result.warnings.includes("DATABASE_UNAVAILABLE"));
  assert.deepEqual(counts,{primary:0,secondary:0,reads:0});
});
test("a malformed result row cannot remove its valid sibling or broaden a ticket tier",async t=>{
  const {runtime,service}=setup(t);
  const good={...eventFixture(),category:"concert" as const};
  good.offers.push({...good.offers[0],id:"expensive",priceMin:600000,priceMax:600000});
  const bad={...good,id:"malformed",evidence:null};
  t.mock.method(service,"searchEvents",async()=>({events:[good,bad],warnings:[],evidence:[],freshness:{checkedAt:null,stale:true}}));
  const r=await runtime.search(query);
  assert.deepEqual(r.events.map(e=>e.id),[good.id]);
  assert.deepEqual(r.events[0].offers.map(o=>o.id),["offer-fixture"]);
  assert.ok(r.warnings.includes("TOOL_UNAVAILABLE"));
});
test("catalog and subsequent model search share a single provider lookup",async t=>{
  const {runtime,service}=setup(t);
  const spy=t.mock.method(service,"searchEvents",async()=>({events:[],warnings:["SEARCH_NO_RESULTS"],evidence:[],freshness:{checkedAt:null,stale:true}}));
  await runtime.execute("search_concert_catalog",{city:"Hà Nội"});
  await runtime.execute("search_events",query);
  assert.equal(spy.mock.callCount(),1);
});

test("Hà Nội under 500k falls back from an excluded catalog ticket and filters live tiers", async t => {
  t.mock.timers.enable({apis:["Date"],now:Date.parse(T0)});
  const old=process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED;
  process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED="1";
  t.after(()=>{
    if(old===undefined)delete process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED;
    else process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED=old;
  });
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  const excluded=await seed(db,500000);
  let primary=0,secondary=0,turns=0;
  const service=new EventService({trust,now:()=>Date.parse(T0),providers:[
    {name:"tavily",async search(){primary++;return [hit()];}},
    {name:"exa",async search(){secondary++;return [];}},
  ],reader:async url=>fixturePage(fixtureEvent({
    "@type":"MusicEvent",name:"Fixture concert",
    offers:[499999,500000,700000].map(price=>({
      "@type":"Offer",name:"Tier "+price,price,priceCurrency:"VND",
    })),
  }),url,T0)});
  const post=createAssistantController(()=>db,()=>async()=>{turns++;return {calls:[]};},service);
  const res=await post(new Request("https://fixture.example.org/api/assistant",{method:"POST",
    headers:{"content-type":"application/json"},body:JSON.stringify({message:text,history:[]})}));
  assert.equal(res.status,200);
  const {data}=await res.json();
  assert.deepEqual({primary,secondary,turns},{primary:1,secondary:0,turns:0});
  assert.equal(data.events.length,1);
  const [event]=data.events;
  assert.notEqual(event.id,excluded.id);
  assert.equal(event.city,"Hà Nội");
  assert.equal(event.category,"concert");
  assert.equal(event.offers.length,1);
  assert.equal(event.offers[0].priceMax,499999);
  assert.equal(event.offers[0].currency,"VND");
  assert.equal(event.offers[0].status,"UNKNOWN");
  assert.doesNotMatch(JSON.stringify(data.evidence),/priceMax=(500000|700000)/);
});
