import {test} from "node:test";
import assert from "node:assert/strict";
import {globSync,readFileSync} from "node:fs";
import {foldCatalog} from "../../src/server/db/catalog-search.ts";
import {importReviewedCatalog} from "../../src/server/db/catalog-import.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";

type Row={
  candidateId:string;title:string;venue:string;provinceCode:string;localStartDate:string;
  startsAt:string|null;endsAt:string|null;sourceIds:string[];occurrenceKey:string;
  status:string;holdReason:string;ticketStatus:string;
  facts:{sourceId:string;checkedAt:string;value:string}[];
};
type Source={sourceId:string;url:string;permissionStatus:string;automationAllowed:boolean;checkedAt:string};
const read=(path:string)=>JSON.parse(readFileSync(path,"utf8"));
const ictDay=(at:string)=>new Date(Date.parse(at)+25200000).toISOString().slice(0,10);
const key=(title:string,date:string)=>foldCatalog(title)+"|"+date;

test("Sprint 5 dry-run: distinct from both research rounds, HOLD cannot reach catalog or ledger",async t=>{
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  const batch=read("docs/data/sprint5/events.json") as {events:Row[];sources:Source[];reviewedAt:string};
  const seen=new Set<string>(),ids=new Set<string>(),slots=new Set<string>();
  for(const file of globSync("docs/data/research/nationwide-research*/**/events.json"))
    for(const e of read(file).events)seen.add(key(e.title,e.localStartDate));
  for(const file of globSync("docs/data/research/nationwide-research*/**/catalog-batch-*.json"))
    for(const {event:e} of read(file).items)if(e.startsAt)seen.add(key(e.title,ictDay(e.startsAt)));
  const sources=new Map(batch.sources.map(s=>[s.sourceId,s]));
  assert.equal(sources.size,batch.sources.length);
  assert.ok(batch.events.length>=100);
  const ref="https://github.com/dinhvien04/EventLink_AI/commit/735f462de2420a777610d8303d266d24d8663aa7";
  for(const e of batch.events){
    assert.ok(e.title && e.venue && e.provinceCode && e.occurrenceKey && e.holdReason);
    assert.equal(seen.has(key(e.title,e.localStartDate)),false,e.title);
    assert.ok(!ids.has(e.candidateId) && !slots.has(e.occurrenceKey));
    ids.add(e.candidateId);slots.add(e.occurrenceKey);
    assert.ok(e.localStartDate>="2027-01-01" && e.localStartDate<="2027-06-30");
    if(e.startsAt)assert.equal(ictDay(e.startsAt),e.localStartDate);
    if(e.endsAt)assert.ok(e.startsAt && Date.parse(e.endsAt)>Date.parse(e.startsAt));
    assert.equal(e.status,"HOLD");
    assert.equal(e.ticketStatus,"UNKNOWN");
    assert.ok(e.sourceIds.length);
    for(const sourceId of e.sourceIds){
      const s=sources.get(sourceId);
      assert.ok(s && new URL(s.url).protocol==="https:");
      assert.equal(s.permissionStatus,"HOLD_PERMISSION");
      assert.equal(s.automationAllowed,false);
      assert.ok(e.facts.some(f=>f.sourceId===sourceId && f.checkedAt===s.checkedAt && f.value));
      // No approved source registration. Even an accidental handoff must fail closed.
      const item={sourceId,occurrenceKey:e.occurrenceKey,observedAt:s.checkedAt,event:e};
      await assert.rejects(importReviewedCatalog(db,{version:1,reviewRef:ref,items:[item]},ref,batch.reviewedAt),
        {code:"SOURCE_NOT_REVIEWED"});
    }
  }
  for(const table of ["workspace_events","workspace_catalog_imports","workspace_quota"])
    assert.equal(db.sqlite.prepare("SELECT count(*) n FROM "+table).get()?.n,0);
});
