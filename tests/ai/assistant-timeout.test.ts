import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { configuredLimits, LimitGate } from "../../src/server/search/limits.ts";
import type { PageReader } from "../../src/server/search/reader.ts";
import type { SequentialSearchQuota } from "../../src/server/search/service.ts";
import type { SearchProvider } from "../../src/server/search/types.ts";
import { FIXTURE_NOW, FIXTURE_TIME, official, fixtureEvent, fixturePage } from "../events/fixtures.ts";

const query = {locale:"vi", categories:["concert"], city:"Hà Nội", maxBudget:499999};
const trust = configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org"});
const concert = (price:number, extra:Record<string,unknown>={}) => fixtureEvent({
  "@type":"MusicEvent", name:"Synthetic concert",
  offers:{"@type":"Offer",name:"GA",price,priceCurrency:"VND"}, ...extra,
});
function setup(t: TestContext, reader: PageReader, timeout=4000, provider?: SearchProvider) {
  // AbortSignal.timeout uses an unref'ed timer. Keep the isolated test process alive.
  const keep = setTimeout(()=>{},timeout+1000);
  t.after(()=>clearTimeout(keep));
  const reserved:string[] = [];
  const quota:SequentialSearchQuota = {
    async reserve(name){reserved.push(name);return {status:"reserved",period:"2026-12-01"};},
    async exhausted(){return false;},
    async markExhausted(){assert.fail("no quota failure");},
  };
  const read = t.mock.fn(reader);
  const service = new EventService({trust, now:()=>FIXTURE_NOW, reader:read,
    gate:new LimitGate({...configuredLimits({}),requestTimeoutMs:timeout}),
    providers:[
      {name:"exa",async search(){assert.fail("premature Exa");}},
      provider ?? {name:"tavily",async search(){
        return Array.from({length:10},(_,i)=>({url:official+"/"+i, title:"fixture",
          snippet:"fixture",provider:"tavily" as const,retrievedAt:FIXTURE_TIME}));
      }},
    ],
  });
  return {go:()=>service.searchEvents(query,quota,true),reserved,read};
}
test("assistant keeps the priced sibling even when readers ignore the deadline",async t=>{
  let slow:AbortSignal|undefined;
  const {go,reserved,read}=setup(t,async (url,_budget,_exact,signal)=>{
    if (url.endsWith("/0")) return fixturePage(concert(499999),url);
    slow=signal;
    return new Promise<never>(()=>{});
  },150);
  const result=await go();
  assert.equal(slow?.aborted,true);
  assert.deepEqual(reserved,["tavily"]);
  assert.equal(read.mock.callCount(),3);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].offers[0].status,"UNKNOWN");
  assert.ok(result.warnings.includes("SOURCE_TIMEOUT"));
  assert.ok(!result.warnings.includes("NO_VERIFIABLE_EVENT_FOUND"));
});
test("provider timeout consumes one reservation, never authorizes Exa or a retry",async t=>{
  const {go,reserved,read}=setup(t,async()=>fixturePage(),80,
    {name:"tavily",search:()=>new Promise<never>(()=>{})});
  const result=await go();
  assert.deepEqual(reserved,["tavily"]);
  assert.equal(read.mock.callCount(),0);
  assert.deepEqual(result.events,[]);
  assert.ok(result.warnings.includes("TAVILY_TIMEOUT"));
});
test("stop after a verified batch, never on a price of 500k or missing evidence",async t=>{
  const {go,read}=setup(t,async url=>{
    const i=Number(url.split("/").at(-1));
    return fixturePage(i===3?concert(450000):i===1?concert(0,{offers:undefined}):concert(500000),url);
  });
  const result=await go();
  assert.equal(read.mock.callCount(),6);
  assert.deepEqual(result.events.map(e=>e.offers[0].priceMax),[450000]);
});
test("each extracted record has one primary rejection or a match, with redacted telemetry",async t=>{
  const log=t.mock.method(console,"info",()=>{});
  const cases=[
    concert(500000),concert(0,{offers:undefined}),
    concert(200000,{location:{...fixtureEvent().location,address:{addressLocality:"Huế",addressCountry:"VN"}}}),
    concert(200000,{startDate:"2026-01-01T10:00:00+07:00",endDate:"2026-01-01T12:00:00+07:00"}),
    fixtureEvent(),
  ];
  const {go}=setup(t,async url=>fixturePage(cases[Number(url.split("/").at(-1))%cases.length],url));
  const result=await go();
  assert.deepEqual(result.events,[]);
  const counts=log.mock.calls.find(c=>c.arguments[0]==="event_discovery")!.arguments[1];
  assert.equal(counts.extracted,counts.matched+Object.values<number>(counts.rejected).reduce((a,b)=>a+b,0));
  assert.equal(counts.rejected.overBudget,2);
  assert.equal(counts.rejected.priceUnknown,2);
  assert.equal(counts.rejected.city,2);
  assert.equal(counts.rejected.ended,2);
  assert.equal(counts.rejected.category,2);
  assert.equal(counts.checks.priceRejected,4);
  assert.doesNotMatch(JSON.stringify(counts),/fixture|Hà Nội|499999|https:/i);
});

test("a slow first batch cannot starve a verified later source",async t=>{
  const {go,read,reserved}=setup(t,async (url,budget,_exact,source)=>{
    if (Number(url.split("/").at(-1))<3) {
      assert.ok(source);
      return new Promise<never>(()=>{});
    }
    assert.equal(budget.signal.aborted,false);
    return fixturePage(concert(390000),url);
  },7000);
  const result=await go();
  assert.equal(read.mock.callCount(),6);
  assert.deepEqual(reserved,["tavily"]);
  assert.ok(result.events.some(e=>e.offers[0]?.priceMax===390000));
  assert.ok(result.warnings.includes("SOURCE_TIMEOUT"));
  assert.ok(!result.warnings.includes("REQUEST_TIMEOUT"));
});
