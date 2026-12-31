import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {audit,candidates,issues,prepare,type Candidate} from "../../scripts/review-holds.ts";

const at="2026-12-31T06:30:00.000Z", now=Date.parse(at);

test("166 HOLD, 69 released, no guessed time or authority",()=>{
  const r=audit(candidates(),now);
  assert.equal(r.total,166);
  assert.equal(r.prior,69);
  assert.equal(r.province["Hồ Chí Minh"],39);
  assert.deepEqual(r.status,{HOLD_MISSING_DATE:2,HOLD_SOURCE_RIGHTS:132,HOLD_UNVERIFIED:32});
  assert.equal(r.need.MISSING_TIME,4);
  assert.equal(r.need.RIGHTS_STORE_DISPLAY,166);
  assert.equal(r.need.EXPIRED,undefined);
  assert.equal(r.evidence.find(x=>x.id==="s5-c-79-121")?.matches[0].decision,"REVIEW");
});
test("invalid dates, place, source and expired schedule are actionable",()=>{
  const r=candidates()[0];
  const errors=issues({...r,localStartDate:"2027-02-30",venue:"",startsAt:"2027-02-30T00:00:00.000Z",
    endsAt:"2027-01-01T00:00:00.000Z",sourceUrl:"http://localhost",timezone:"UTC"},now);
  for (const key of ["INVALID_DAY","INVALID_START","INVALID_END","INVALID_URL","MISSING_VENUE","TIMEZONE"])
    assert.ok(errors.includes(key),key);
  assert.ok(issues({...r,sourceUrl:""},now).includes("MISSING_URL"));
  assert.ok(issues(r,Date.parse("2028-01-01")).includes("EXPIRED"));
});
test("operator-only decision must pass rights and real importer on scratch database",async()=>{
  const item=JSON.parse(readFileSync("docs/data/research/nationwide-research-2026-12-29/release/catalog-batch-01.json","utf8")).items[0];
  const reviewRef="https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40);
  item.event.id="event_"+"e".repeat(24);
  item.event.startsAt="2027-06-29T06:00:00.000Z";
  item.event.endsAt=null;
  item.event.title="QA synthetic fixture";
  item.occurrenceKey="qa-only-synthetic";
  const row:Candidate={...item.event,candidateId:"test",localStartDate:"2027-06-29",sourceUrl:item.event.officialUrl};
  const d={candidateId:"test",rightsRef:"TEST ONLY",expiresAt:"2027-07-01T00:00:00.000Z",verified:true,storeAllowed:true,displayAllowed:true,item};
  const approve=(changes:Partial<typeof d>)=>prepare([row],at,{decisions:[{...d,...changes}],reviewRef},reviewRef);
  for(const changes of [{storeAllowed:false},{displayAllowed:false},{verified:false},{rightsRef:""},{expiresAt:at}])
    await assert.rejects(approve(changes),/Missing review/);
  await assert.rejects(approve({item:{...item,sourceId:"unregistered"}}));
  assert.equal((await approve({})).items.length,1);
});
