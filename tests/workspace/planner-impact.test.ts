import assert from "node:assert/strict";
import { test } from "node:test";
import { persistCatalogEvent,getCatalogEvent } from "../../src/server/db/catalog.ts";
import { planEventTrip } from "../../src/server/planner/index.ts";
import { compareResourceImpact,createImpact,updateImpact,deleteImpact,listImpact } from "../../src/server/impact/index.ts";
import { deleteWorkspace } from "../../src/server/db/session.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { addSession,eventFixture,T0,tick } from "./fixtures.ts";
const base={budget:100000,currency:"VND",travelMode:"public_transport",travelMinutes:40,
 costs:[{label:"Travel",amount:20000,basis:"user_recorded"}]};
const measure={currency:"VND",basis:"estimated",baseline:{label:"Baseline",cost:100000,minutes:60},comparison:{label:"Proposed",cost:50000,minutes:45}};
test("unknown ticket cost is not treated as zero; true zero is preserved",async()=>{
 const partial=await planEventTrip(base);
 assert.equal(partial.total,null);assert.equal(partial.partialTotal,20000);assert.equal(partial.remainingBudget,null);
 assert.equal(partial.budgetStatus,"unknown");assert.ok(partial.unknowns.includes("Ticket / registration"));
 const all=await planEventTrip({...base,costs:[...base.costs,{label:"Ticket",amount:0,basis:"user_recorded"}]});
 assert.equal(all.total,20000);assert.equal(all.remainingBudget,80000);assert.equal(all.budgetStatus,"within_budget");
 const over=await planEventTrip({...base,budget:100});
 assert.equal(over.budgetStatus,"over_budget");
});
test("manual currency amounts use exact minor units; reject forged sources and invalid amounts",async()=>{
 const usd=await planEventTrip({budget:1,currency:"USD",travelMode:"walking",travelMinutes:0,costs:[
 {label:"Ticket",amount:0.1,basis:"user_recorded"},{label:"Travel",amount:0.2,basis:"estimated"}]});
 assert.equal(usd.total,0.3);assert.equal(usd.remainingBudget,0.7);
 await assert.rejects(planEventTrip({...base,costs:[{label:"Travel",amount:0.5,basis:"user_recorded"}]}));
 await assert.rejects(planEventTrip({...base,costs:[{label:"Ticket",amount:0,basis:"verified",evidenceIds:["fake"]}]}));
 await assert.rejects(planEventTrip({...base,costs:[{label:"Ticket",amount:-1,basis:"user_recorded"}]}));
 await assert.rejects(planEventTrip({...base,costs:[{label:"Ticket",amount:1,basis:"unknown"}]}));
});
test("catalog uses authorized fresh evidence and source-backed alternatives only",async()=>{
 const db=new SqliteWorkspace();try{
  await persistCatalogEvent(db,eventFixture(),T0);
  await persistCatalogEvent(db,eventFixture({id:"cheaper",price:25000}),T0);
  await persistCatalogEvent(db,eventFixture({id:"other-venue",price:10000,venue:"Other"}),T0);
  await persistCatalogEvent(db,eventFixture({id:"sold-out",status:"SOLD_OUT",price:1000}),T0);
  await persistCatalogEvent(db,eventFixture({id:"secondary",sourceType:"secondary",status:"AVAILABLE_VERIFIED",price:0}),T0);
  await persistCatalogEvent(db,eventFixture({id:"unknown-stock",status:"UNKNOWN",price:0}),T0);
  const unknownPrice=await planEventTrip({...base,eventId:"unknown-stock"},db,T0);assert.equal(unknownPrice.total,20000);assert.match(unknownPrice.warnings.join(" "),/availability is unknown/);
  const secondary=await getCatalogEvent(db,"secondary",T0);assert.equal(secondary?.offers[0].status,"UNKNOWN");
  const p=await planEventTrip({...base,eventId:"event-fixture",offerId:"offer-fixture"},db,T0);
  assert.equal(p.total,70000);assert.equal(p.remainingBudget,30000);assert.equal(p.items[0].basis,"verified");
  assert.ok(p.evidence.some(e=>e.id==="event-fixture-evidence"));
  const form=await planEventTrip({budget:100000,currency:"VND",travelMode:"public_transport",travelMinutes:30,eventId:"event-fixture",locale:"vi",
    costs:[{label:"Vé / đăng ký",amount:null,basis:"unknown"},{label:"Đi lại khứ hồi",amount:20000,basis:"user_recorded"},{label:"Chi phí khác",amount:0,basis:"user_recorded"}]},db,T0);
  assert.equal(form.total,70000);assert.equal(form.unknowns.length,0);assert.equal(form.items.length,3);
  assert.ok(p.alternatives.some(a=>a.eventId==="cheaper"&&a.estimatedTotal===45000));
  assert.ok(p.alternatives.some(a=>a.eventId==="other-venue"&&a.budgetFit==="ticket_only_within_budget"&&a.estimatedTotal===null));
  assert.ok(!p.alternatives.some(a=>["sold-out","secondary"].includes(a.eventId)));
  const stale=await planEventTrip({...base,eventId:"event-fixture"},db,tick(7));
  assert.equal(stale.total,null);assert.equal(stale.alternatives.length,0);
 }finally{db.close();}
});
test("impact calculation labels projections and recorded comparisons, unknown and negative differences",()=>{
 const p=compareResourceImpact(measure);assert.equal(p.costDifference,50000);assert.equal(p.timeDifference,15);assert.match(p.caveats.join(" "),/Projected/);
 const actual=compareResourceImpact({...measure,basis:"user_recorded",comparison:{label:"Actual",cost:120000,minutes:null}});
 assert.equal(actual.costDifference,-20000);assert.equal(actual.timeDifference,null);assert.match(actual.caveats.join(" "),/Self-reported/);
 const unknown=compareResourceImpact({...measure,basis:"unknown",comparison:{label:"Unknown",cost:null,minutes:null}});
 assert.equal(unknown.costDifference,null);
 assert.throws(()=>compareResourceImpact({...measure,basis:"unknown"}));
});
test("impact CRUD owner isolation, edit, delete and complete workspace erasure",async()=>{
 const db=new SqliteWorkspace();try{
  await addSession(db,"alice");await addSession(db,"bob");
  const a=await createImpact(db,"alice",measure,T0);
  const b=await createImpact(db,"bob",measure,T0);
  assert.equal((await listImpact(db,"alice")).length,1);
  await assert.rejects(updateImpact(db,"bob",a.id,measure,T0),/not found/);
  await assert.rejects(deleteImpact(db,"bob",a.id),/not found/);
  const updated=await updateImpact(db,"alice",a.id,{...measure,basis:"user_recorded"},tick(1));
  assert.equal(updated.basis,"user_recorded");assert.equal(updated.recordedAt,T0);
  await deleteWorkspace(db,"alice");
  assert.deepEqual(await listImpact(db,"alice"),[]);
  assert.equal((await listImpact(db,"bob"))[0].id,b.id);
  await deleteImpact(db,"bob",b.id);assert.deepEqual(await listImpact(db,"bob"),[]);
 }finally{db.close();}
});
