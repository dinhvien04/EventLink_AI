import { test } from "node:test";
import assert from "node:assert/strict";
import { compareOccurrences } from "../../src/server/events/occurrence.ts";
import { eventLifecycle } from "../../src/lib/event-lifecycle.ts";

const start = "2027-01-01T16:00:00.000Z";
const show = {title:"Sơn Tùng M-TP", city:"Hà Nội", venue:"Sân vận động Mỹ Đình",
  category:"concert", startsAt:start, artistNames:["Ca sĩ Sơn Tùng M-TP"], sourceUrl:"https://a.vn/show"};
test("same concert from two sites, aliases and uncertain evidence",()=>{
  const other = {...show,title:"Son Tung MTP",venue:"SVĐ Quốc Gia Mỹ Đình",city:"HN",
    artistNames:["Son Tung MTP"],sourceUrl:"https://b.vn/show"};
  const match = compareOccurrences(show,other);
  assert.equal(match.decision,"MATCH");
  assert.ok(match.reasons.includes("different_urls"));
  assert.equal(compareOccurrences(show,{...other,venue:null}).decision,"REVIEW");
  assert.equal(compareOccurrences(show,{...other,artistNames:["Other"]}).decision,"REVIEW");
  assert.equal(compareOccurrences(show,{...other,startsAt:"2027-01-01T15:00:00Z"}).decision,"DISTINCT");
});
test("two fixtures sharing a league or date are not interchangeable",()=>{
  const game = {...show, category:"sports",title:"V.League 1 · CAHN – Hải Phòng"};
  assert.equal(compareOccurrences(game,{...game,title:"VLeague 1 · Công an Hà Nội – Hải Phòng"}).decision,"MATCH");
  assert.equal(compareOccurrences(game,{...game,title:"V.League 1 · CAHN – Hà Nội"}).decision,"DISTINCT");
  assert.equal(compareOccurrences(game,{...game,startsAt:"2027-01-02T16:00:00Z"}).decision,"DISTINCT");
});
test("ICT midnight, overnight, missing end, notices and ticket state",()=>{
  const e = {startsAt:start,endsAt:"2027-01-03T00:00:00Z"};
  const time = Date.parse(start);
  assert.equal(eventLifecycle(e,time-8*86400000).phase,"SCHEDULED");
  assert.equal(eventLifecycle(e,time-1).phase,"UPCOMING");
  assert.deepEqual(eventLifecycle(e,time+86400000,undefined,true),{phase:"HAPPENING_NOW",ticket:"SOLD_OUT",visible:true});
  assert.equal(eventLifecycle(e,Date.parse(e.endsAt)).phase,"ENDED");
  for(const state of ["CANCELLED","POSTPONED"] as const) assert.equal(eventLifecycle(e,time,state).visible,false);
  const unknown = {...e,endsAt:null};
  assert.equal(eventLifecycle(unknown,time).phase,"UNKNOWN");
  assert.equal(eventLifecycle(unknown,time+3600000).visible,false);
  assert.equal(eventLifecycle({startsAt:null,endsAt:null},time).phase,"UNKNOWN");
});
