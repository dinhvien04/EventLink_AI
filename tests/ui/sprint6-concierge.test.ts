import assert from "node:assert/strict";
import test from "node:test";
import { parseTurn } from "../../src/lib/concierge.ts";
import { shortlist } from "../../src/lib/concierge-actions.ts";
import { concierge } from "../../src/lib/concierge-runtime.ts";
import { fixture, now as iso } from "./personalization-fixture.ts";
const now = Date.parse(iso);

for (const [text, city, reject] of [
  ["concert quang ngai", "Kon Tum", "Quảng Nam"],
  ["concert Kon Tum", "Kon Tum", "Quảng Ngãi"],
  ["concert Hai Phong", "Hải Dương", "Quảng Ninh"],
  ["concert Quang Ninh", "Hạ Long", "Hải Phòng"],
  ["concert da nang", "Hội An", "Huế"],
  ["concert Quang Nam", "Hội An", "Đà Nẵng"],
  ["concert thua thien hue", "Huế", "Hội An"],
  ["concert lam dong", "Đà Lạt", "Nha Trang"],
  ["concert o Ba Ria - Vung Tau", "Vũng Tàu", "TP.HCM"],
  ["concert o Ba Ria - Vung Tau", "Bà Rịa", "Bình Dương"],
  ["concert hcm", "Bình Dương", "Bình Phước"],
  ["concert Ha Long Quang Ninh", "Hạ Long", "Vân Đồn"],
]) test(text + " preserves the most specific area", () => {
  const q = parseTurn(text, now);
  assert.equal(q.intent,"search");
  assert.ok(q.city);
  assert.equal(shortlist([{...fixture(),city}],q,now).length,1);
  assert.equal(shortlist([{...fixture(),city:reject}],q,now).length,0);
});
test("unrelated cities still need clarification", () =>
  assert.equal(parseTurn("concert Ha Noi va Hue",now).intent,"clarify"));

test("weekend free concerts need evidence, a valid end and matching city", () => {
  const q = parseTurn("concert mien phi cuoi tuan nay o hn",now);
  const a = fixture();
  const free = {...a,offers:[{...a.offers[0],priceMin:0,priceMax:0}]};
  assert.deepEqual(shortlist([
    {...a,id:"paid"}, {...a,id:"missing",offers:[]},
    {...free,id:"late",startsAt:"2027-01-04T13:00:00Z"},
    {...free,id:"past",startsAt:"2027-01-01T10:00:00Z",endsAt:iso},
    free
  ],q,now).map(x=>x.event.id),[a.id]);
});

for (const [question,expected] of [
  ["concert hn 200k cho 2 nguoi",false],["concert miễn phí",false],
  ["concert hn 600k cho 2 nguoi",true]
] as const) test("standing offer respects "+question, async t=>{
  t.mock.method(Date,"now",()=>now);
  const a=fixture();
  a.offers[0].priceMin=a.offers[0].priceMax=0;
  a.offers.push({...a.offers[0],id:"standing",seatingType:"standing",category:"Standing A",priceMin:150000,priceMax:250000,evidenceIds:["standing"]});
  a.evidence.push({...a.evidence[1],id:"standing",excerpt:"Standing A"});
  t.mock.method(globalThis,"fetch",async (url:string)=>Response.json({ok:true,data:url.startsWith("/api/catalog")?
    {events:[a],persistedEventIds:[a.id],evidence:[],warnings:[],freshness:{checkedAt:iso,stale:true},nextCursor:null}:{event:a}}));
  const signal=new AbortController().signal;
  const first=await concierge(question,[],"vi",signal);
  assert.equal(first.response.events.length,1);
  const reply=await concierge("vé đứng thì sao?",[first],"vi",signal);
  assert.equal(reply.response.answer.includes("Standing A"),expected);
  assert.deepEqual(reply.response.events.flatMap(e => e.offers.map(o => o.id)), expected ? ["standing"] : []);
});

test("#73: persisted press evidence cannot migrate across IDs or unlock ticket actions",()=>{
  const a=fixture();
  const article = {...a,officialUrl:null,offers:[],accessibility:{status:"unknown" as const,details:null,evidenceIds:[]},
    evidence:[{...a.evidence[0],sourceType:"secondary" as const}]};
  const reports = new Map([[a.id,a.evidence[0].url]]);
  const q=parseTurn("concert hn",now);
  assert.equal(shortlist([article],q,now,reports).length,1);
  assert.equal(shortlist([{...article,id:"other"}],q,now,reports).length,0);
  assert.equal(shortlist([article],q,now,new Map([[a.id,"https://example.test/other"]])).length,0);
  assert.equal(shortlist([article],parseTurn("vé đứng",now,q),now,reports).length,0);
});
