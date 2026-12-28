import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fromNeon,encodePostgresStatement } from "../../src/server/db/neon.ts";
import { sql,one } from "../../src/server/db/client.ts";
import { persistCatalogEvent,getCatalogEvent } from "../../src/server/db/catalog.ts";
import { reserveQuota,deleteWorkspace,cleanExpiredWorkspace } from "../../src/server/db/session.ts";
import { addWatch,listWatches,listNotifications,markNotificationRead,runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { planEventTrip } from "../../src/server/planner/index.ts";
import { createImpact,updateImpact,listImpact } from "../../src/server/impact/index.ts";
import { addSession,eventFixture,officialEvidence,T0,tick } from "./fixtures.ts";

test("Postgres parameter binding keeps values separate and rejects invalid placeholders",()=>{
 const input="' OR 1=1 --";
 assert.deepEqual(encodePostgresStatement(sql("SELECT ?,?,?",input,3_000_000_000,null)),{sql:"SELECT $1,$2,$3",params:[input,3_000_000_000,null]});
 assert.throws(()=>encodePostgresStatement(sql("SELECT ?",1,2)));
 assert.throws(()=>encodePostgresStatement(sql("SELECT ?",1.5)));
});
const testUrlFile=process.env.EVENTLINK_NEON_TEST_URL_FILE;
// Never run write tests against a production DATABASE_URL. A disposable branch
// must have a separately created guard table with the exact marker below.
test("live disposable Neon branch: catalog, budget, concurrency, alerts, isolation and deletion",{skip:!testUrlFile,timeout:120_000},async()=>{
 const db=fromNeon(readFileSync(testUrlFile!,"utf8").trim());
 const marker=await one<{marker:string}>(db,"SELECT marker FROM workspace_neon_test_guard LIMIT 1");
 assert.equal(marker?.marker,"workspace-schema-test");
 const key=crypto.randomUUID(),a=key+"-a",b=key+"-b",eventId=key+"-event",alt=key+"-alt";
 const big=3_000_000_000;
 try{
  await addSession(db,a);await addSession(db,b);
  await persistCatalogEvent(db,eventFixture({id:eventId,price:big}),T0);
  await persistCatalogEvent(db,eventFixture({id:alt,price:25_000}),T0);
  const catalog=await getCatalogEvent(db,eventId,T0);
  assert.equal(catalog?.offers[0].priceMin,big);
  assert.equal(catalog?.startsAt,tick(48));
  const plan=await planEventTrip({eventId,currency:"VND",budget:big+100_000,travelMode:"walking",travelMinutes:30,
   costs:[{label:"Travel",amount:20_000,basis:"user_recorded"}]},db,T0);
  assert.equal(plan.total,big+20_000);assert.equal(plan.remainingBudget,80_000);
  assert.ok(plan.alternatives.some(v=>v.eventId===alt&&v.estimatedTotal===45_000));
  const w=await addWatch(db,a,{eventId,consent:true},T0);
  assert.equal((await addWatch(db,a,{eventId,consent:true},T0)).id,w.id);
  await addWatch(db,b,{eventId,consent:true},T0);
  const release=tick(6);
  let calls=0;
  const first=await runWatchScheduler(db,async()=>{calls++;return {status:"UPCOMING_RELEASE",checkedAt:T0,releaseAt:release,evidence:[officialEvidence()]};},{now:()=>T0});
  assert.equal(first.checked,1);assert.equal(calls,1);
  assert.deepEqual(await listNotifications(db,a),[]);
  const results=await Promise.all(Array.from({length:3},()=>runWatchScheduler(db,async()=>{
   calls++;return {status:"ON_SALE_UNVERIFIED",checkedAt:release,releaseAt:release,evidence:[officialEvidence(release)]};
  },{now:()=>release})));
  assert.equal(calls,2);assert.equal(results.reduce((n,r)=>n+r.checked,0),1);
  const alerts=await listNotifications(db,a);
  assert.equal(alerts.length,2);assert.equal((await listNotifications(db,b)).length,2);
  assert.ok(alerts.every(n=>n.deliveryStatus==="stored"&&n.channel==="in_app"));
  assert.ok(alerts.some(n=>n.kind==="RELEASE_DUE"));
  assert.equal((await listWatches(db,a,release))[0].changes.length,2);
  await assert.rejects(markNotificationRead(db,b,alerts[0].id,release),/not found/);
  assert.equal((await markNotificationRead(db,a,alerts[0].id,release)).readAt,release);
  const input={currency:"VND",basis:"estimated",baseline:{label:"Expected",cost:big,minutes:120},comparison:{label:"Proposed",cost:25_000,minutes:45}};
  const impact=await createImpact(db,a,input,T0);
  assert.equal(impact.costDifference,big-25_000);
  await assert.rejects(updateImpact(db,b,impact.id,input,T0),/not found/);
  const actual=await updateImpact(db,a,impact.id,{...input,basis:"user_recorded",comparison:{label:"Actual",cost:big+50_000,minutes:130}},release);
  assert.equal(actual.costDifference,-50_000);assert.equal(actual.timeDifference,-10);
  assert.equal((await listImpact(db,a))[0].recordedAt,T0);
  assert.deepEqual(await listImpact(db,b),[]);
  const quotas=await Promise.all(Array.from({length:8},()=>reserveQuota(db,key,3,T0)));
  assert.equal(quotas.filter(Boolean).length,3);
  assert.equal(await reserveQuota(db,key+"-zero",0,T0),false);
  assert.equal((await one<{n:number}>(db,"SELECT used n FROM workspace_quota WHERE bucket=?",key))?.n,3);
  await deleteWorkspace(db,a);
  assert.deepEqual(await listWatches(db,a),[]);assert.deepEqual(await listNotifications(db,a),[]);assert.deepEqual(await listImpact(db,a),[]);
  assert.equal((await listWatches(db,b,release)).length,1);
  await db.query(sql("UPDATE workspace_sessions SET expires_at=? WHERE id=?",tick(7),b));
  await cleanExpiredWorkspace(db,tick(8));
  assert.deepEqual(await listWatches(db,b),[]);assert.deepEqual(await listNotifications(db,b),[]);
  await assert.rejects(db.batch([sql("UPDATE workspace_events SET title=? WHERE id=?","rollback",eventId),
   sql("INSERT INTO workspace_watches(id,owner_id,target_id,created_at,updated_at) VALUES(?,?,?,?,?)",key,a,key,T0,T0)]));
  assert.equal((await getCatalogEvent(db,eventId,T0))?.title,"Synthetic "+eventId);
 }finally{
  await deleteWorkspace(db,a);await deleteWorkspace(db,b);
  await cleanExpiredWorkspace(db,tick(8));
 }
});
