import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {loadRelease,checkNewEvents} from "../../scripts/dry-run-catalog.ts";
import {reviewVenues,type VenueReview} from "../../scripts/review-catalog-venues.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {sql} from "../../src/server/db/client.ts";
import type {ReviewedCatalogItem} from "../../src/server/db/catalog-import.ts";

const read=(file:string)=>JSON.parse(readFileSync("docs/"+file+".json","utf8"));
const now="2026-12-31T06:00:00.000Z";

test("venue rehearsal matches both reviewed schedules and blocks expiry, rights, drift and duplicates",async t=>{
  const db=new SqliteWorkspace(),env=process.env;
  t.after(()=>{db.close();process.env=env;});
  process.env={NODE_ENV:"test"};
  assert.equal(await loadRelease(db,now),69);
  const points=read("data/sprint5/locations"),[stadium,airport]=points;
  const statuses=async(input:unknown,at=now)=>(await reviewVenues(db,input,at)).map(r=>r.status);
  assert.deepEqual(await statuses(points),["PENDING_REVIEW","PENDING_REVIEW"]);
  assert.deepEqual(await statuses([airport,airport]),["DUPLICATE","DUPLICATE"]);
  for(const [change,reason] of [
    [{eventId:"wrong"},"INVALID_ID"],[{city:"Vân Đồn"},"VENUE_MISMATCH"],[{venue:"Mỹ Đình"},"VENUE_MISMATCH"],
    [{longitudeE6:105.7},"ACCURACY_REVIEW"],[{confidence:"MEDIUM"},"ACCURACY_REVIEW"],
    [{permissionRef:"Public"},"SOURCE_REVIEW"],[{policyUrl:"https://example.org/"},"SOURCE_REVIEW"],
    [{status:"REVOKED"},"REVOKED"],[{method:"city center"},"SOURCE_REVIEW"],
    [{expiresAt:now},"INVALID_WINDOW"],[{expiresAt:airport.expiresAt},"INVALID_WINDOW"]
  ] as const)assert.deepEqual(await statuses([{...stadium,...change}]),[reason]);
  assert.deepEqual(await statuses(points,stadium.expiresAt),["MISSING_OR_INACTIVE","PENDING_REVIEW"]);
  process.env.EVENTLINK_MANUAL_CATALOG_URLS="[]";
  assert.deepEqual(await statuses(points),["SCHEDULE_RIGHTS","SCHEDULE_RIGHTS"]);
  assert.equal(db.sqlite.prepare("SELECT * FROM workspace_catalog_locations").all().length,0);
});

test("separate fixture approval pins coordinates, evidence and schedule; replay cannot overwrite a point",async t=>{
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  await loadRelease(db,now);
  const p={...read("data/sprint5/locations")[0],status:"APPROVED",confidence:"HIGH",method:"P625"};
  const [candidate]=await reviewVenues(db,[p],now);
  assert.equal(candidate.status,"PENDING_REVIEW");
  const grant={digest:candidate.digest!,validUntil:p.expiresAt};
  const policy:VenueReview={approved:new Map([[p.eventId,grant]]),revoked:new Set()};
  const check=async(point=p,rules=policy,apply=true)=>(await reviewVenues(db,[point],now,rules,apply))[0].status;
  assert.equal(await check(p,policy,false),"ELIGIBLE");
  assert.equal(await check({...p,latitudeE6:p.latitudeE6+1}),"PENDING_REVIEW");
  assert.equal(await check(p,{...policy,revoked:new Set([p.sourceUrl])}),"REVOKED");
  grant.validUntil=now;
  assert.equal(await check(),"PENDING_REVIEW");
  grant.validUntil=p.expiresAt;
  assert.equal(await check(),"INSERTED");
  assert.equal(await check(),"REPLAYED");
  await db.query(sql("UPDATE workspace_catalog_locations SET latitude_e6=latitude_e6+1 WHERE event_id=?",p.eventId));
  assert.equal(await check(),"CONFLICT");
  await db.query(sql("UPDATE workspace_events SET starts_at=? WHERE id=?","2027-01-02T12:35:00.000Z",p.eventId));
  assert.equal(await check(),"PENDING_REVIEW");
});

test("offline recovery preserves released facts and audits only new, distinct performances",async t=>{
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  await loadRelease(db,now);
  const batch=read("data/research/nationwide-research-round2/release/catalog-batch-04");
  const original:ReviewedCatalogItem=batch.items[0];
  const later=structuredClone(original);
  later.observedAt=now;
  later.event.evidence.forEach(e=>e.retrievedAt=now);
  later.event.title="Replacement";
  const collision=structuredClone(original);
  collision.occurrenceKey+="-new";
  collision.event.id="event_0123456789abcdef01234567";
  collision.event.evidence.forEach(e=>e.id="new-"+e.id);
  const extra=structuredClone(collision);
  extra.event.startsAt="2027-01-09T12:30:00.000Z";
  extra.event.endsAt="2027-01-09T14:10:00.000Z";
  const items=[original,later,collision,extra,extra,{...extra,sourceId:"new"},{...extra,event:{...extra.event,venue:null}}];
  const results=await checkNewEvents(db,{version:1,items},now);
  assert.deepEqual(results.map(r=>r.status),["REPLAYED","CONFLICT_OR_INVALID","CONFLICT_OR_INVALID","INSERT_AND_REPLAY_OK","REPLAYED","SOURCE_REVIEW","INCOMPLETE_OR_EXPIRED"]);
  assert.equal(db.sqlite.prepare("SELECT title FROM workspace_events WHERE id=?").get(original.event.id)?.title,original.event.title);
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM workspace_catalog_imports").get()?.n,70);
});

test("a ledger failure rolls back the new occurrence and its evidence, then a retry is idempotent",async t=>{
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  await loadRelease(db,now);
  const item:ReviewedCatalogItem=read("data/research/nationwide-research-round2/release/catalog-batch-04").items[0];
  item.occurrenceKey+="-rollback";
  item.event.id="event_abcdefabcdefabcdefabcdef";
  item.event.startsAt="2027-01-09T12:30:00.000Z";
  item.event.endsAt="2027-01-09T14:10:00.000Z";
  item.event.evidence.forEach(e=>e.id="rollback-"+e.id);
  const run=async()=>(await checkNewEvents(db,{version:1,items:[item]},now))[0].status;
  const counts=()=>["workspace_events","workspace_evidence","workspace_catalog_imports"].map(table=>
    db.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);
  const before=counts();
  db.sqlite.exec("CREATE TEMP TRIGGER stop_ledger BEFORE INSERT ON workspace_catalog_imports BEGIN SELECT RAISE(ABORT,'stop ledger'); END");
  assert.equal(await run(),"CONFLICT_OR_INVALID");
  assert.deepEqual(counts(),before);
  db.sqlite.exec("DROP TRIGGER stop_ledger");
  assert.equal(await run(),"INSERT_AND_REPLAY_OK");
  assert.equal(await run(),"REPLAYED");
  assert.equal(counts()[0],70);
  assert.equal(counts()[2],70);
});
