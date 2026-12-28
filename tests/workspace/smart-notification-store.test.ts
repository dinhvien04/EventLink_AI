import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { one, sql, type WorkspaceDb } from "../../src/server/db/client.ts";
import { deleteWorkspace } from "../../src/server/db/session.ts";
import { addWatch } from "../../src/server/watchlist/index.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { collectConcertBatch } from "../../src/server/concerts/collector.ts";
import { runConcertSync } from "../../src/server/db/concerts/sync.ts";
import { createDurableSmartNotificationStore } from "./sqlite-notification-store.ts";
import { SMART_NOTIFICATION_KINDS } from "../../src/contracts/notifications.ts";
import { addSession, tick } from "./fixtures.ts";
import { fixtureEvent, fixturePage } from "../events/fixtures.ts";
import { configuredTrust, extractEvents } from "../../src/server/events/extraction.ts";
import { neonSmartNotificationStoreFor } from "../../src/server/notifications/composition.ts";
import { drainConcertNoticeQueue, noticeQueueHealth, noticeRetryDelay, NOTICE_MAX_ATTEMPTS } from "../../src/server/notifications/queue.ts";
import { detectConcertNotices } from "../../src/server/notifications/detector.ts";
import { configureSmartNotificationStore, type ConcertNoticeSnapshot, type NoticeOfferHistory } from "../../src/server/notifications/port.ts";

// Only synthetic test pages. No real source, sender, production DB or mock runtime.
const url="https://notice.fixture.example.org/events/one";
const source="direct-fixture";
const t0=tick(0), t1=tick(2), t2=tick(4), release=tick(1);
function raw(eventOverrides:Record<string,unknown>={},offerOverrides:Record<string,unknown>={}) {
 return fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC concert",identifier:{"@type":"PropertyValue",propertyID:"fixture-show",value:"provider-one"},performer:{"@type":"Person",name:"Hòa"},
  offers:{"@type":"Offer",name:"General",sku:"one",price:100000,priceCurrency:"VND",availability:"InStock",...offerOverrides},
  ...eventOverrides});
}
function snapshot(at:string,eventOverrides:Record<string,unknown>={},offerOverrides:Record<string,unknown>={}):ConcertNoticeSnapshot{
 const [ex]=extractEvents(fixturePage(raw(eventOverrides,offerOverrides),url,at),configuredTrust(),Date.parse(at),true);
 return {sourceId:source,occurrenceKey:"provider-one",sourceUrl:url,direct:true,complete:true,observedAt:at,firstSeenAt:t0,
  event:ex.event,artistNames:ex.concertDetails!.artistNames,onSaleAt:ex.concertDetails!.onSaleAt};
}
function history(s:ConcertNoticeSnapshot):NoticeOfferHistory {
 const o=s.event.offers[0];
 return {sourceId:s.sourceId,sourceUrl:s.sourceUrl,occurrenceKey:s.occurrenceKey,eventId:s.event.id,offerId:o.id,category:o.category,
  direct:true,complete:true,observedAt:s.observedAt,priceMin:o.priceMin,priceMax:o.priceMax,currency:o.currency,status:o.status,
  evidence:s.event.evidence.filter(e=>o.evidenceIds.includes(e.id))};
}
function setup(t:TestContext) {
 const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"notice.fixture.example.org",EVENTLINK_SMART_NOTIFICATIONS_ENABLED:"1",EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS:JSON.stringify([{sourceId:source,sourceUrl:url,propertyId:"fixture-show"}])};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 t.after(()=>{for(const [k,v] of Object.entries(previous))if(v===undefined)delete process.env[k];else process.env[k]=v;});
}
test("all nine verified kinds persist with exact owner/artist/watch consent; replay, revocation, expiry and erasure",async t=>{
 setup(t);const db=new SqliteWorkspace();
 try {
  for(const owner of ["a","b","late","revoked","expired","mismatch"])await addSession(db,owner,t0);
  const store=createDurableSmartNotificationStore(db);
  const upcoming=snapshot(t0,{}, {availability:undefined,availabilityStarts:release});
  const opened=snapshot(t1,{}, {availabilityStarts:release,price:150000});
  const sold=snapshot(t2,{}, {availability:"SoldOut",price:150000});
  const reopened=snapshot(tick(6),{}, {price:150000});
  const moved=snapshot(t1,{eventStatus:"EventRescheduled",startDate:"2027-01-11T10:00:00+07:00",endDate:"2027-01-11T12:00:00+07:00"},{availability:undefined});
  const postponed=snapshot(t1,{eventStatus:"EventPostponed"},{availability:undefined});
  const cancelled=snapshot(t1,{eventStatus:"EventCancelled"},{availability:undefined});
  for(const s of [upcoming,moved])await persistCatalogEvent(db,s.event,s.observedAt);
  for(const owner of ["a","b","late","revoked","expired","mismatch"])await addWatch(db,owner,{eventId:upcoming.event.id,consent:true},t0);
  for(const kind of SMART_NOTIFICATION_KINDS){
   for(const owner of ["a","revoked"])await store.setPreference(owner,{kind,enabled:true,consent:true},t0);
   await store.setPreference("late",{kind,enabled:true,consent:true},tick(12));
  }
  await store.setArtistFollow("a",{name:" HOÀ ",enabled:true,consent:true},t0);
  await store.setArtistFollow("a",{name:"Hoà",enabled:true,consent:true},t1); // distinct accented spelling from Hòa
  await store.setArtistFollow("a",{name:"Ho\u0300a",enabled:true,consent:true},t0); // decomposed Hòa
  await store.setArtistFollow("revoked",{name:"Hòa",enabled:true,consent:true},t0);
  await store.setArtistFollow("revoked",{name:"Hòa",enabled:false,consent:true},t1);
  const stale=await store.setArtistFollow("revoked",{name:"Hòa",enabled:true,consent:true},t0).catch(()=>null);
  assert.equal(stale,null);
  assert.equal((await store.list("revoked")).artistFollows[0].enabled,false);
  await store.setArtistFollow("expired",{name:"Hòa",enabled:true,consent:true},t0);
  await store.setArtistFollow("mismatch",{name:"Hoa",enabled:true,consent:true},t0);
  await store.setPreference("mismatch",{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},t0);
  for(const kind of SMART_NOTIFICATION_KINDS)await store.setPreference("expired",{kind,enabled:true,consent:true},t0);
  await db.query(sql("UPDATE workspace_sessions SET expires_at=? WHERE id=?",t0,"expired"));
  for(const kind of SMART_NOTIFICATION_KINDS)await store.setPreference("revoked",{kind,enabled:false,consent:true},t0);
  const cases=[
   [upcoming,null],[opened,upcoming],[sold,opened],[reopened,sold],[moved,upcoming],[postponed,upcoming],[cancelled,upcoming]
  ] as const;
  const kinds=new Set<string>();
  for(const [current,previous] of cases){
   const candidates=detectConcertNotices({current,previous,history:previous?[history(previous)]:[],now:current.observedAt});
   for(const candidate of candidates){
    kinds.add(candidate.kind);
    const result=await Promise.all([store.enqueueEligible(candidate,current.observedAt),store.enqueueEligible(candidate,current.observedAt)]);
    assert.equal(result.reduce((a,b)=>a+b,0),1,candidate.kind);
    assert.equal(await store.enqueueEligible(candidate,current.observedAt),0);
   }
  }
  assert.deepEqual([...kinds].sort(),[...SMART_NOTIFICATION_KINDS].sort());
  const inbox=await createDurableSmartNotificationStore(db).list("a");
  assert.equal(inbox.unreadCount,9);assert.equal(inbox.notifications.length,9);
  for(const owner of ["b","late","revoked","mismatch"])assert.equal((await store.list(owner)).unreadCount,0);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_smart_notifications WHERE owner_id=?","expired"))?.n,0);
  await assert.rejects(store.list("expired"));
  await assert.rejects(store.markRead("b",inbox.notifications[0].id,tick(8)));
  const receipt=await store.markRead("a",inbox.notifications[0].id,tick(8));
  assert.equal((await store.markRead("a",receipt.id,tick(9))).readAt,receipt.readAt);
  assert.equal((await store.list("a")).unreadCount,8);
  await deleteWorkspace(db,"a",tick(9));
  for(const table of ["workspace_smart_notifications","workspace_smart_notification_preferences","workspace_artist_subscriptions"])
   assert.equal((await one<{n:number}>(db,`SELECT COUNT(*) n FROM ${table} WHERE owner_id=?`,"a"))?.n,0);
  await assert.rejects(store.list("a"));
 }finally{db.close();}
});

test("actual collector -> committed source sync -> persisted artist notification; incomplete source invalidates continuity",async t=>{
 setup(t); const db=new SqliteWorkspace();
 configureSmartNotificationStore(createDurableSmartNotificationStore);
 t.after(()=>configureSmartNotificationStore(neonSmartNotificationStoreFor));
 try{
  await addSession(db,"fan",t0);
  const store=createDurableSmartNotificationStore(db);
  await store.setPreference("fan",{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},t0);
  await store.setArtistFollow("fan",{name:"Hòa",enabled:true,consent:true},t0);
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",source,url,"event",t0));
  const sync=await runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw(),u,t0);
  }}),{now:()=>t0});
  assert.equal(sync.status,"success",JSON.stringify(sync));
  const inbox=await store.list("fan");
  assert.equal(inbox.notifications.length,1);
  assert.equal(inbox.notifications[0].kind,"ARTIST_CONCERT_NEW");
  assert.equal(inbox.notifications[0].eventId,snapshot(t0).event.id);
  // B #26 event lifecycle remains valid when offers are absent.
  await addWatch(db,"fan",{eventId:inbox.notifications[0].eventId!,consent:true},t0);
  await store.setPreference("fan",{kind:"CONCERT_CANCELLED",enabled:true,consent:true},t0);
  await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",t1,source));
  const cancelled=await runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw({eventStatus:"EventCancelled",offers:undefined}),u,t1);
  }}),{now:()=>t1});
  assert.equal(cancelled.status,"success",JSON.stringify(cancelled));
  assert.ok((await store.list("fan")).notifications.some(n=>n.kind==="CONCERT_CANCELLED"));
  await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",t2,source));
  const failed=await runConcertSync(db,async()=>({sourceId:source,items:[],complete:false,warnings:["SOURCE_UNAVAILABLE"]}),{now:()=>t2});
  assert.equal(failed.status,"failed");
  assert.equal((await one<{continuous:number}>(db,"SELECT continuous FROM workspace_concert_notice_snapshots WHERE source_id=?",source))?.continuous,0);
 }finally{db.close();}
});

test("catalog, evidence, history, snapshot and candidates roll back together on failed queue write",async t=>{
 setup(t);const db=new SqliteWorkspace();
 configureSmartNotificationStore(createDurableSmartNotificationStore);
 t.after(()=>configureSmartNotificationStore(neonSmartNotificationStoreFor));
 try{
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",source,url,"event",t0));
  db.sqlite.exec("CREATE TRIGGER fail_queue BEFORE INSERT ON workspace_concert_notice_queue BEGIN SELECT RAISE(ABORT,'synthetic queue failure'); END");
  const sync=await runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw(),u,t0);
  }}),{now:()=>t0});
  assert.equal(sync.status,"failed");assert.ok(sync.warnings.includes("CATALOG_PERSISTENCE_INCOMPLETE"));
  for(const table of ["workspace_events","workspace_evidence","workspace_offers","workspace_concert_meta","workspace_concert_observations","workspace_concert_notice_snapshots","workspace_concert_notice_queue"])
   assert.equal((await one<{n:number}>(db,`SELECT count(*) n FROM ${table}`))?.n,0);
 }finally{db.close();}
});

test("durable handoff survives stop before fanout, retries partial writes without duplicate or revoked/expired/late recipients",async t=>{
 setup(t);const db=new SqliteWorkspace(),at=t1,retryAt=new Date(Date.parse(at)+61_000).toISOString();
 const store=createDurableSmartNotificationStore(db);
 configureSmartNotificationStore(createDurableSmartNotificationStore);
 t.after(()=>configureSmartNotificationStore(neonSmartNotificationStoreFor));
 try{
  for(const owner of ["eligible","revoked","expired","late","erased"]){
   await addSession(db,owner,t0);
   if(owner==="late")continue;
   await store.setPreference(owner,{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},t0);
   await store.setArtistFollow(owner,{name:"Hòa",enabled:true,consent:true},t0);
  }
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",source,url,"event",at));
  // Simulate abrupt stop at the claim boundary: the transaction has already
  // committed, but no fan-out call or notification insert can have occurred.
  const stopped:WorkspaceDb={dialect:"sqlite",batch:s=>db.batch(s),query:s=>{
   if(s.sql.startsWith("UPDATE workspace_concert_notice_queue SET status='leased'"))throw new Error("synthetic process interruption");
   return db.query(s);
  }};
  const first=await runConcertSync(stopped,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw(),u,at);
  }}),{now:()=>at});
  assert.equal(first.status,"success");assert.ok(first.warnings.includes("SMART_NOTIFICATION_RETRY_PENDING"));
  const queued=await one<{status:string;attempts:number}>(db,"SELECT status,attempts FROM workspace_concert_notice_queue");
  assert.deepEqual({...queued},{status:"pending",attempts:0});
  assert.equal((await one<{continuous:number}>(db,"SELECT continuous FROM workspace_concert_notice_snapshots"))?.continuous,1);
  assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_smart_notifications"))?.n,0);
  await store.setPreference("revoked",{kind:"ARTIST_CONCERT_NEW",enabled:false,consent:true},retryAt);
  await db.query(sql("UPDATE workspace_sessions SET expires_at=? WHERE id=?",at,"expired"));
  await deleteWorkspace(db,"erased",retryAt);
  await store.setPreference("late",{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},retryAt);
  await store.setArtistFollow("late",{name:"Hòa",enabled:true,consent:true},retryAt);
  // Re-approve a different property ID: DO NOT reinterpret the queued proof.
  const approval=process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS!;
  process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS=JSON.stringify([{sourceId:source,sourceUrl:url,propertyId:"different"}]);
  assert.equal((await drainConcertNoticeQueue(db,store,()=>retryAt)).done,0);
  process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS=approval;
  // An occurrence approval cannot substitute for recurring collection rights.
  const deny=()=>null;
  const blocked=await runConcertSync(db,async()=>{throw Error("idle must not fetch");},{now:()=>retryAt,authorizeCollection:deny});
  assert.equal(blocked.noticeQueue?.blocked,1);
  assert.equal((await store.list("eligible")).unreadCount,0);
  assert.deepEqual({...await one<Record<string,unknown>>(db,"SELECT status,attempts FROM workspace_concert_notice_queue")},{status:"pending",attempts:0});
  const failure=await drainConcertNoticeQueue(db,{async enqueueEligible(c,now,fence){
   await store.enqueueEligible(c,now,fence);
   throw new Error("synthetic interruption after durable inbox insert");
  }},()=>retryAt);
  assert.equal(failure.retry,1);
  assert.equal((await store.list("eligible")).unreadCount,1);
  assert.equal((await one<{status:string}>(db,"SELECT status FROM workspace_concert_notice_queue"))?.status,"pending");
  const recoveredAt=new Date(Date.parse(retryAt)+61_000).toISOString();
  const result=await Promise.all([runConcertSync(db,async()=>{throw Error("idle must not fetch");},{now:()=>recoveredAt}),drainConcertNoticeQueue(db,store,()=>recoveredAt)]);
  assert.equal(result[0].status,"idle");
  assert.deepEqual({...await one<Record<string,unknown>>(db,"SELECT status,attempts FROM workspace_concert_notice_queue")},{status:"done",attempts:2});
  assert.equal((await store.list("eligible")).unreadCount,1);
  assert.equal((await store.list("late")).unreadCount,0);
  assert.equal((await store.list("revoked")).unreadCount,0);
  assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_smart_notifications"))?.n,1);
 }finally{db.close();}
});

test("expired lease recovery, stale acknowledgement fencing, terminal expiry and attempt cap",async t=>{
 setup(t);const db=new SqliteWorkspace(),at=t1,later=new Date(Date.parse(at)+121_000).toISOString();
 configureSmartNotificationStore(createDurableSmartNotificationStore);
 t.after(()=>configureSmartNotificationStore(neonSmartNotificationStoreFor));
 try{
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",source,url,"event",at));
  let calls=0;
  configureSmartNotificationStore(d=>({...createDurableSmartNotificationStore(d),async enqueueEligible(){calls++;throw Error("temporary");}}));
  await runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw(),u,at);
  }}),{now:()=>at});
  assert.equal(calls,1);
  const job=await one<{candidate_key:string}>(db,"SELECT candidate_key FROM workspace_concert_notice_queue");
  assert.ok(job);
  // A killed worker leaves a lease behind; the next worker reclaims only after expiry.
  await db.query(sql("UPDATE workspace_concert_notice_queue SET status='leased',lease_token=?,lease_until=? WHERE candidate_key=?","old",later,job.candidate_key));
  assert.equal((await drainConcertNoticeQueue(db,{async enqueueEligible(){throw Error("must not claim");}},()=>at)).done,0);
  const afterLease=new Date(Date.parse(later)+1).toISOString();
  const result=await drainConcertNoticeQueue(db,{async enqueueEligible(c,_now,fence){
   assert.notEqual(fence?.token,"old");
   // Simulate replacement worker acquiring the job while this worker was paused.
   await db.query(sql("UPDATE workspace_concert_notice_queue SET lease_token=? WHERE candidate_key=?","replacement",c.key));
   return 0;
  }},()=>afterLease);
  assert.equal(result.done,0);assert.equal(result.retry,1);
  assert.deepEqual({...await one<Record<string,unknown>>(db,"SELECT status,lease_token FROM workspace_concert_notice_queue")},{status:"leased",lease_token:"replacement"});
  await db.query(sql("UPDATE workspace_concert_notice_queue SET attempts=?,lease_until=? WHERE candidate_key=?",NOTICE_MAX_ATTEMPTS,afterLease,job.candidate_key));
  const dead=await drainConcertNoticeQueue(db,{async enqueueEligible(){throw Error("terminal must not deliver");}},()=>afterLease);
  assert.equal(dead.dead,1);
  assert.deepEqual({...await one<Record<string,unknown>>(db,"SELECT status,last_error,lease_token FROM workspace_concert_notice_queue")},{status:"dead",last_error:"RETRY_EXHAUSTED",lease_token:null});
  // Separate terminal expiry, using the same synthetic payload in a second
  // independent fixture row, not a real candidate or production operation.
  await db.query(sql(`INSERT INTO workspace_concert_notice_queue(candidate_key,source_id,source_url,property_id,observed_at,candidate_json,created_at,available_at,expires_at)
    SELECT ?,source_id,source_url,property_id,observed_at,candidate_json,created_at,created_at,? FROM workspace_concert_notice_queue WHERE candidate_key=?`,
    "b".repeat(64),later,job.candidate_key));
  assert.equal((await drainConcertNoticeQueue(db,{async enqueueEligible(){throw Error("expired must not deliver");}},()=>afterLease)).dead,1);
  assert.deepEqual({...await one<Record<string,unknown>>(db,"SELECT status,last_error FROM workspace_concert_notice_queue WHERE candidate_key=?","b".repeat(64))},{status:"dead",last_error:"EXPIRED"});
  // Once terminal, count persists during later idle runs; no payload is exposed.
  const next=await runConcertSync(db,async()=>{throw Error("must remain idle");},{now:()=>afterLease});
  assert.equal(next.status,"idle");
  assert.ok(next.warnings.includes("SMART_NOTIFICATION_RETRY_DEAD"));
  assert.equal(next.noticeQueue?.dead,2);
  assert.equal(next.noticeQueue?.deadExpired,1);
  assert.equal(next.noticeQueue?.deadExhausted,1);
  assert.equal(next.noticeQueue?.due,0);
  assert.ok(!JSON.stringify(next.noticeQueue).includes(job.candidate_key));
 }finally{db.close();}
});

test("lost atomic acknowledgement preserves committed snapshot; retries without duplicate",async t=>{
 setup(t);const db=new SqliteWorkspace();
 configureSmartNotificationStore(createDurableSmartNotificationStore);
 t.after(()=>configureSmartNotificationStore(neonSmartNotificationStoreFor));
 try{
  await addSession(db,"fan",t0);
  const store=createDurableSmartNotificationStore(db);
  await store.setPreference("fan",{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},t0);
  await store.setArtistFollow("fan",{name:"Hòa",enabled:true,consent:true},t0);
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",source,url,"event",t1));
  const lost:WorkspaceDb={dialect:"sqlite",query:s=>db.query(s),async batch(stmts){
   const r=await db.batch(stmts);
   if(stmts.some(s=>s.sql.includes("INSERT INTO workspace_concert_notice_queue")))throw Error("synthetic lost catalog+handoff acknowledgement");
   return r;
  }};
  const result=await runConcertSync(lost,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw(),u,t1);
  }}),{now:()=>t1});
  assert.equal(result.status,"failed"); // caller cannot claim an uncertain write
  assert.equal((await one<{continuous:number}>(db,"SELECT continuous FROM workspace_concert_notice_snapshots"))?.continuous,1);
  assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_events"))?.n,1);
  assert.equal((await store.list("fan")).unreadCount,1);
  const next=await runConcertSync(db,async()=>{throw Error("must be idle");},{now:()=>t1});
  assert.equal(next.status,"idle");assert.equal((await store.list("fan")).unreadCount,1);
 }finally{db.close();}
});

test("queue health reports blocked and due backlog without exposing payloads; retry cadence is capped",async t=>{
 setup(t);const db=new SqliteWorkspace();
 configureSmartNotificationStore(d=>({...createDurableSmartNotificationStore(d),async enqueueEligible(){throw Error("temporary");}}));
 t.after(()=>configureSmartNotificationStore(neonSmartNotificationStoreFor));
 try{
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",source,url,"event",t0));
  await runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(raw(),u,t0);
  }}),{now:()=>t0});
  const after=new Date(Date.parse(t0)+8*60_000).toISOString();
  const approval=process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS;
  process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS="[]";
  const blocked=await noticeQueueHealth(db,after);
  assert.equal(blocked.blocked,1);assert.equal(blocked.due,0);assert.equal(blocked.oldestDueAt,null);
  process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS=approval;
  const due=await noticeQueueHealth(db,after);
  assert.equal(due.blocked,0);assert.equal(due.due,1);assert.equal(due.dueLagMs,7*60_000);
  assert.deepEqual([1,2,3,4,5,6,7,8].map(noticeRetryDelay),[60000,120000,240000,480000,960000,1920000,3600000,3600000]);
  assert.ok(!JSON.stringify(due).includes(url));
 }finally{db.close();}
});
