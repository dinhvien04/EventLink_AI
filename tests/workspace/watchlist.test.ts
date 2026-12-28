import assert from "node:assert/strict";
import { test } from "node:test";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { addWatch,changeWatch,listWatches,listNotifications,markNotificationRead,removeWatch,runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { reserveQuota,deleteWorkspace } from "../../src/server/db/session.ts";
import { one,sql,encodeRestStatement,fromD1Rest } from "../../src/server/db/client.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { addSession,eventFixture,officialEvidence,T0,tick } from "./fixtures.ts";
test("watch consent, deduplication across sessions, atomic state changes and inbox alerts",async()=>{
 const db=new SqliteWorkspace();try{
  await addSession(db,"a");await addSession(db,"b");await persistCatalogEvent(db,eventFixture(),T0);
  await assert.rejects(addWatch(db,"a",{eventId:"event-fixture"},T0),/consent/);
  await assert.rejects(addWatch(db,"a",{eventId:"event-fixture",offerId:"wrong",consent:true},T0),/offer/);
  const a=await addWatch(db,"a",{eventId:"event-fixture",consent:true},T0);
  assert.equal(a.eventTitle,"Synthetic event-fixture");
  const a2=await addWatch(db,"a",{eventId:"event-fixture",consent:true},T0);assert.equal(a.id,a2.id);
  const b=await addWatch(db,"b",{eventId:"event-fixture",consent:true},T0);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_watch_targets"))?.n,1);
  let calls=0;
  const release=tick(6);
  const first=await runWatchScheduler(db,async()=>{calls++;return {status:"UPCOMING_RELEASE",checkedAt:T0,evidence:[officialEvidence()],releaseAt:release}},{now:()=>T0});
  assert.equal(first.checked,1);assert.equal(calls,1);assert.deepEqual(await listNotifications(db,"a"),[]);
  const reports=await Promise.all([
   runWatchScheduler(db,async()=>{calls++;return {status:"ON_SALE_UNVERIFIED",checkedAt:release,evidence:[officialEvidence(release)],releaseAt:release}},{now:()=>release}),
   runWatchScheduler(db,async()=>{calls++;return {status:"ON_SALE_UNVERIFIED",checkedAt:release,evidence:[officialEvidence(release)],releaseAt:release}},{now:()=>release})
  ]);
  assert.equal(reports.reduce((s,r)=>s+r.checked,0),1);assert.equal(calls,2);
  const alerts=await listNotifications(db,"a");assert.equal(alerts.length,2);
  assert.ok(alerts.some(n=>n.kind==="STATUS_CHANGED"));assert.ok(alerts.some(n=>n.kind==="RELEASE_DUE"));
  assert.ok(alerts.every(n=>n.deliveryStatus==="stored"&&n.channel==="in_app"));
  assert.equal((await listNotifications(db,"b")).length,2);
  assert.equal((await listWatches(db,"a",release))[0].status,"ON_SALE_UNVERIFIED");
  await assert.rejects(markNotificationRead(db,"b",alerts[0].id,release),/not found/);
  await markNotificationRead(db,"a",alerts[0].id,release);
  assert.ok((await listNotifications(db,"a")).some(n=>n.readAt===release));
  await assert.rejects(removeWatch(db,"b",a.id),/not found/);
  await changeWatch(db,"b",{id:b.id,enabled:false,consent:true},release);
  const next=tick(9);
  await runWatchScheduler(db,async()=>({status:"SOLD_OUT",checkedAt:next,evidence:[officialEvidence(next)],releaseAt:release}),{now:()=>next});
  assert.equal((await listNotifications(db,"a")).filter(n=>n.kind==="RELEASE_DUE").length,1);
  assert.equal((await listNotifications(db,"b")).length,2);
  await deleteWorkspace(db,"a");assert.deepEqual(await listWatches(db,"a"),[]);assert.deepEqual(await listNotifications(db,"a"),[]);
  assert.equal((await listWatches(db,"b")).length,1);
 }finally{db.close();}
});
test("unknown/stale or failed checks never produce false availability; quota and retry are bounded",async()=>{
 const db=new SqliteWorkspace();try{
  await addSession(db,"a");await persistCatalogEvent(db,eventFixture(),T0);
  await addWatch(db,"a",{eventId:"event-fixture",consent:true},T0);
  const noEvidence=await runWatchScheduler(db,async()=>({status:"AVAILABLE_VERIFIED",checkedAt:T0,evidence:[]}),{now:()=>T0});
  assert.equal(noEvidence.checked,1);assert.equal((await listWatches(db,"a",T0))[0].status,"UNKNOWN");
  const due=tick(12);
  let called=0;
  const quota=await runWatchScheduler(db,async()=>{called++;throw new Error("must not run")},{now:()=>due,dailyLimit:1});
  assert.equal(quota.quotaExhausted,true);assert.equal(called,0);
  const failAt=tick(25);
  const failed=await runWatchScheduler(db,async()=>{throw new Error("provider 429 / secret not logged");},{now:()=>failAt});
  assert.equal(failed.failed,1);assert.equal((await listWatches(db,"a",failAt))[0].status,"UNKNOWN");
  assert.ok(!(await listWatches(db,"a",failAt))[0].lastError?.includes("secret"));
  assert.deepEqual(await listNotifications(db,"a"),[]);
  assert.equal(await reserveQuota(db,"fixture",1,T0),true);
  assert.equal(await reserveQuota(db,"fixture",1,T0),false);
 }finally{db.close();}
});
test("SQLite schema enforces FK rollback; REST binding only parameterizes values",async()=>{
 const db=new SqliteWorkspace();try{
  await addSession(db,"a");
  await assert.rejects(db.batch([sql("UPDATE workspace_sessions SET expires_at=? WHERE id=?",tick(1),"a"),sql("INSERT INTO workspace_watches(id,owner_id,target_id,enabled,created_at,updated_at) VALUES(?,?,?,?,?,?)","x","a","missing",1,T0,T0)]));
  assert.notEqual((await one<{expires_at:string}>(db,"SELECT expires_at FROM workspace_sessions WHERE id=?","a"))?.expires_at,tick(1));
  const encoded=encodeRestStatement(sql("SELECT ?,?,?","' OR 1=1 --",42,null));
  assert.deepEqual(encoded,{sql:"SELECT ?,CAST(? AS INTEGER),NULL",params:["' OR 1=1 --","42"]});
  assert.throws(()=>encodeRestStatement(sql("SELECT ?",1,2)));
  let payload:unknown;
  const fakeFetch:typeof fetch=async(_url,init)=>{payload=JSON.parse(String(init?.body));return new Response(JSON.stringify({success:true,result:[{success:true,results:[{n:1}],meta:{changes:0}}]}));};
  const rest=fromD1Rest({accountId:"0".repeat(32),databaseId:"00000000-0000-0000-0000-000000000000",apiToken:"test-only",fetcher:fakeFetch});
  const r=await rest.query<{n:number}>(sql("SELECT ? n",1));assert.equal(r.rows[0].n,1);
  assert.deepEqual(payload,{sql:"SELECT CAST(? AS INTEGER) n",params:["1"]});
 }finally{db.close();}
});
test("offer-scoped verification cannot accept another category or stale evidence",async()=>{
 const db=new SqliteWorkspace();try{
  await addSession(db,"a");await persistCatalogEvent(db,eventFixture(),T0);
  await addWatch(db,"a",{eventId:"event-fixture",offerId:"offer-fixture",consent:true},T0);
  const wrong=await runWatchScheduler(db,async()=>({status:"AVAILABLE_VERIFIED",offerId:"another-offer",checkedAt:T0,evidence:[officialEvidence()]}),{now:()=>T0});
  assert.equal(wrong.checked,1);assert.equal((await listWatches(db,"a",T0))[0].status,"UNKNOWN");
  const next=tick(12);
  await runWatchScheduler(db,async()=>({status:"AVAILABLE_VERIFIED",offerId:"offer-fixture",checkedAt:next,evidence:[officialEvidence(T0)]}),{now:()=>next});
  assert.equal((await listWatches(db,"a",next))[0].status,"UNKNOWN");
  assert.deepEqual(await listNotifications(db,"a"),[]);
  const later=tick(24);
  const correct=await runWatchScheduler(db,async()=>({status:"AVAILABLE_VERIFIED",offerId:"offer-fixture",checkedAt:later,evidence:[officialEvidence(later)]}),{now:()=>later});
  assert.equal(correct.checked,1);assert.equal((await listWatches(db,"a",later))[0].status,"AVAILABLE_VERIFIED");
 }finally{db.close();}
});
test("monitoring timeout releases lease, uses backoff and never stores success",async()=>{
 const db=new SqliteWorkspace();try{
  await addSession(db,"a");await persistCatalogEvent(db,eventFixture(),T0);await addWatch(db,"a",{eventId:"event-fixture",consent:true},T0);
  let aborted=false;
  const r=await runWatchScheduler(db,(_request,signal)=>new Promise((_resolve,reject)=>signal.addEventListener("abort",()=>{aborted=true;reject(new Error("aborted"));},{once:true})),
    {now:()=>T0,timeoutMs:250});
  assert.equal(r.failed,1);assert.equal(r.checked,0);assert.ok(aborted);
  const row=await one<{lease_token:string|null;next_check_at:string}>(db,"SELECT lease_token,next_check_at FROM workspace_watch_targets");
  assert.equal(row?.lease_token,null);assert.ok(row!.next_check_at>T0);
  assert.deepEqual(await listNotifications(db,"a"),[]);
 }finally{db.close();}
});
test("shared target cap and per-owner cap apply on insertion and index-backed lookups",async()=>{
 const db=new SqliteWorkspace();try{
  await persistCatalogEvent(db,eventFixture(),T0);
  for(let i=0;i<50;i++){await addSession(db,"owner"+i);await addWatch(db,"owner"+i,{eventId:"event-fixture",consent:true},T0);}
  await addSession(db,"too-many");
  await assert.rejects(addWatch(db,"too-many",{eventId:"event-fixture",consent:true},T0),/50 subscribers/);
  for(let i=0;i<20;i++){
    await persistCatalogEvent(db,eventFixture({id:"own-"+i}),T0);
    if(i<19)await addWatch(db,"owner0",{eventId:"own-"+i,consent:true},T0);
  }
  await assert.rejects(addWatch(db,"owner0",{eventId:"own-19",consent:true},T0),/20 watches/);
  const r=await db.query<{detail:string}>(sql("EXPLAIN QUERY PLAN SELECT id FROM workspace_events WHERE city=? AND starts_at>=? ORDER BY starts_at,id LIMIT 5","Hà Nội",T0));
  assert.ok(r.rows.some(x=>x.detail.includes("workspace_events_city_start")));
  const watchPlan=await db.query<{detail:string}>(sql("EXPLAIN QUERY PLAN SELECT id FROM workspace_watches WHERE owner_id=? ORDER BY created_at DESC,id LIMIT 30","owner0"));
  assert.ok(watchPlan.rows.some(x=>x.detail.includes("workspace_watches_owner")));
 }finally{db.close();}
});
