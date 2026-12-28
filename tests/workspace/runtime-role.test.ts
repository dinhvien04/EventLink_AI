import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fromNeon } from "../../src/server/db/neon.ts";
import { configureWorkspaceDb, one, sql, type QueryResult, type WorkspaceDb } from "../../src/server/db/client.ts";
import { reserveAssistantInference, deleteWorkspace, eraseWorkspaceRequest, sessionFor } from "../../src/server/db/session.ts";
import { runConcertSync } from "../../src/server/db/concerts/sync.ts";
import { listConcerts, concertHistory } from "../../src/server/db/concerts/catalog.ts";
import { addWatch, listWatches, listNotifications, markNotificationRead, runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { addSession, eventFixture, officialEvidence, T0, tick } from "./fixtures.ts";
import { collectConcertBatch } from "../../src/server/concerts/collector.ts";
import { fixtureEvent, fixturePage } from "../events/fixtures.ts";
import { drainConcertNoticeQueue } from "../../src/server/notifications/queue.ts";
import { createNeonSmartNotificationStore } from "../../src/server/notifications/neon-store.ts";
import type { NotificationCandidate } from "../../src/server/notifications/port.ts";
import { createNotificationController } from "../../src/server/notifications/controller.ts";
import { isNotificationInbox, applyInboxRead } from "../../src/lib/notifications.ts";

const liveFile=process.env.EVENTLINK_NEON_TEST_URL_FILE;
const runtimeLoginFile=process.env.EVENTLINK_NEON_RUNTIME_LOGIN_TEST_URL_FILE;
const readUrl=(file:string)=>readFileSync(file,"utf8").trim();
// Prefer separately authenticated pooled runtime credentials from secure URL
// files; retain the guarded SET LOCAL ROLE fixture only for older tests.
function restricted(admin:WorkspaceDb):WorkspaceDb {
 if(runtimeLoginFile){
  const adminURL=new URL(readUrl(liveFile!)),runtimeURL=new URL(readUrl(runtimeLoginFile));
  // Match the guarded isolated database and endpoint before permitting writes.
  // Never expose either URL, and do not rely on an admin SET ROLE simulation.
  assert.ok(runtimeURL.hostname.split(".")[0].endsWith("-pooler"),"runtime connection must use pooled endpoint");
  assert.ok(runtimeURL.hostname.replace(/-pooler(?=\.)/,"")===adminURL.hostname.replace(/-pooler(?=\.)/,"")
   && runtimeURL.pathname===adminURL.pathname,"runtime endpoint/database must match the guarded administrator connection");
  assert.ok(runtimeURL.username!==adminURL.username,"runtime login must be independent of administrator");
  return fromNeon(runtimeURL.toString());
 }
 return {dialect:"postgres",
  async query<T>(s:Parameters<WorkspaceDb["query"]>[0]){
   return (await admin.batch([sql("SET LOCAL ROLE eventlink_runtime"),s]))[1] as QueryResult<T>;
  },
  async batch(stmts){return (await admin.batch([sql("SET LOCAL ROLE eventlink_runtime"),...stmts])).slice(1);}
 };
}
const externalTables=["workspace_notification_delivery_preferences","workspace_notification_outbox","workspace_notification_attempts"];
const tables=[
 "workspace_events","workspace_evidence","workspace_offers","workspace_sessions",
 "workspace_watch_targets","workspace_watches","workspace_watch_changes","workspace_notifications",
 "workspace_impact","workspace_quota","workspace_concert_sources","workspace_concert_runs",
 "workspace_concert_meta","workspace_concert_observations",
 "workspace_artist_subscriptions","workspace_smart_notification_preferences","workspace_concert_notice_snapshots","workspace_concert_notice_queue"
];
test("isolated Neon: restricted runtime role, concert sync, owner isolation and append-only history",
 {skip:!liveFile||process.env.EVENTLINK_NEON_TEST_RUNTIME_ROLE!=="1",timeout:120_000},async t=>{
 const admin=fromNeon(readUrl(liveFile!));
 // A distinct, manually provisioned marker is required before every write.
 assert.equal((await one<{marker:string}>(admin,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-runtime-role-test");
 const db=restricted(admin);
 const permissions=await one<{role:string;authenticated_role:string;dangerous:boolean}>(db,`SELECT current_user AS role, session_user AS authenticated_role,
  (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR pg_has_role(current_user,'neon_superuser','MEMBER')
   OR has_schema_privilege(current_user,'public','CREATE') OR has_database_privilege(current_user,current_database(),'CREATE')) AS dangerous
  FROM pg_roles WHERE rolname=current_user`);
 const expectedRole=runtimeLoginFile?decodeURIComponent(new URL(readUrl(runtimeLoginFile)).username):"eventlink_runtime";
 assert.equal(permissions?.role,expectedRole);
 assert.equal(permissions?.dangerous,false);
 if(runtimeLoginFile)assert.equal(permissions?.authenticated_role,expectedRole,"test must authenticate as runtime, not SET ROLE");
 else assert.notEqual(permissions?.authenticated_role,expectedRole);
 for(const table of externalTables){
  const grants=await one(db,"SELECT has_table_privilege(current_user,?,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS access, has_any_column_privilege(current_user,?,'SELECT,INSERT,UPDATE,REFERENCES') AS columns",table,table);
  assert.deepEqual(grants,{access:false,columns:false},table);
 }
 for(const table of tables){
  const privileges=await one<{read:boolean;truncate:boolean}>(db,
   "SELECT has_table_privilege(current_user,?,'SELECT') AS read, has_table_privilege(current_user,?,'TRUNCATE') AS truncate",table,table);
  assert.deepEqual(privileges,{read:true,truncate:false},table);
 }
 const boundary=await one(db,`SELECT
  has_table_privilege(current_user,'workspace_concert_sources','INSERT') AS source_insert,
  has_column_privilege(current_user,'workspace_concert_sources','url','UPDATE') AS source_url,
  has_column_privilege(current_user,'workspace_concert_sources','enabled','UPDATE') AS source_enable,
  has_column_privilege(current_user,'workspace_concert_sources','lease_token','UPDATE') AS source_lease,
  has_table_privilege(current_user,'workspace_concert_observations','UPDATE') AS history_update,
  has_table_privilege(current_user,'workspace_concert_observations','DELETE') AS history_delete,
  has_table_privilege(current_user,'workspace_events','DELETE') AS event_delete`);
 assert.deepEqual(boundary,{source_insert:false,source_url:false,source_enable:false,source_lease:true,history_update:false,history_delete:false,event_delete:false});
 // Exercise actual SQL permission failures, not just the ACL catalog.
 for(const probe of [
  "UPDATE workspace_concert_sources SET enabled=0 WHERE false",
  "UPDATE workspace_concert_observations SET status='UNKNOWN' WHERE false",
  "DELETE FROM workspace_concert_observations WHERE false",
  "UPDATE workspace_smart_notification_preferences SET owner_id='x' WHERE false",
  "UPDATE workspace_artist_subscriptions SET artist_key='x' WHERE false",
  "UPDATE workspace_artist_subscriptions SET notify_status=1 WHERE false",
  "UPDATE workspace_concert_notice_snapshots SET occurrence_key='x' WHERE false",
  "DELETE FROM workspace_concert_notice_snapshots WHERE false",
  "UPDATE workspace_concert_notice_queue SET candidate_json='{}' WHERE false",
  "UPDATE workspace_concert_notice_queue SET expires_at=now() WHERE false",
  "DELETE FROM workspace_concert_notice_queue WHERE false",
  "SELECT id FROM workspace_notification_outbox LIMIT 0"
 ]) await assert.rejects(db.query(sql(probe)),/42501/,probe);
 const original=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(original===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=original;});
 const sourceId="runtime-role-"+crypto.randomUUID(),url="https://organizer.fixture.example.org/"+sourceId;
 const eventId="event_"+crypto.randomUUID().replaceAll("-","").slice(0,24),offerId="offer_"+crypto.randomUUID().replaceAll("-","").slice(0,24);
 t.after(async()=>{
  await admin.query(sql("UPDATE workspace_concert_sources SET enabled=0 WHERE id=?",sourceId));
  // This test's fixed-clock reservations belong exclusively to the guarded,
  // dedicated database; restore its synthetic bucket for the next suite.
  await admin.query(sql("DELETE FROM workspace_quota WHERE bucket='retrieval:source-operations' AND period=?",T0.slice(0,10)));
 });
 // The source registry is deliberately seeded by the isolated administrator.
 await admin.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",sourceId,url,"event",T0));
 let clock=T0,price=50000;
 const collector=async()=>{
  const e=eventFixture({id:eventId,at:clock,price,status:"SOLD_OUT"});
  e.category="concert";e.officialUrl=url;e.evidence=e.evidence.map(v=>({...v,url}));
  e.offers=e.offers.map(o=>({...o,id:offerId,bookingUrl:url}));
  return {sourceId,items:[{event:e,artistNames:[],onSaleAt:null,observedAt:clock}],warnings:[],complete:true};
 };
 assert.equal((await runConcertSync(db,collector,{now:()=>clock})).saved,1);
 assert.equal((await runConcertSync(db,collector,{now:()=>clock})).status,"idle");
 clock=tick(6);price=60000;
 assert.equal((await runConcertSync(db,collector,{now:()=>clock})).saved,1);
 const req=(query="")=>new Request("https://fixture.example.org/api/concerts"+query);
 assert.ok((await listConcerts(db,req(),clock)).items.some(x=>x.event.id===eventId));
 assert.deepEqual((await concertHistory(db,req("?offerId="+offerId),eventId,clock)).observations.map(x=>x.priceMin),[50000,60000]);
 // Retry at the same timestamp must not duplicate the observation.
 await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",clock,sourceId));
 assert.equal((await runConcertSync(db,collector,{now:()=>clock})).saved,1);
 assert.equal((await concertHistory(db,req("?offerId="+offerId),eventId,clock)).observations.length,2);
 const a=crypto.randomUUID(),b=crypto.randomUUID();
 t.after(async()=>{await deleteWorkspace(db,a);await deleteWorkspace(db,b);});
 await addSession(db,a,clock);await addSession(db,b,clock);
 assert.equal(await reserveAssistantInference(db,a,clock),true);
 await addWatch(db,a,{eventId,offerId,consent:true},clock);
 await addWatch(db,b,{eventId,offerId,consent:true},clock);
 const release=tick(7);
 const evidence=(at:string)=>[{...officialEvidence(at),url}];
 assert.equal((await runWatchScheduler(db,async()=>({status:"UPCOMING_RELEASE",offerId,checkedAt:clock,releaseAt:release,evidence:evidence(clock)}),{now:()=>clock,maxChecks:1})).checked,1);
 assert.equal((await runWatchScheduler(db,async()=>({status:"ON_SALE_UNVERIFIED",offerId,checkedAt:release,releaseAt:release,evidence:evidence(release)}),{now:()=>release,maxChecks:1})).checked,1);
 const alerts=await listNotifications(db,a);
 assert.ok(alerts.length>=1);
 await assert.rejects(markNotificationRead(db,b,alerts[0].id,release),/not found/i);
 await markNotificationRead(db,a,alerts[0].id,release);
 await deleteWorkspace(db,a,release);
 assert.equal(await reserveAssistantInference(db,a,release),false);
 assert.deepEqual(await listWatches(db,a,release),[]);
 assert.deepEqual(await listNotifications(db,a),[]);
 assert.equal((await listWatches(db,b,release)).length,1);
});


test("isolated Neon: restricted collector -> canonical smart inbox -> notification API -> UI contract",
 {skip:!liveFile||process.env.EVENTLINK_NEON_TEST_RUNTIME_ROLE!=="1",timeout:240_000},async t=>{
 const admin=fromNeon(readUrl(liveFile!));
 assert.equal((await one<{marker:string}>(admin,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-runtime-role-test");
 const db=restricted(admin);
 const sourceId="lead2-"+crypto.randomUUID(),url="https://notice.fixture.example.org/"+sourceId,artist="Synthetic artist "+sourceId;
 const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"notice.fixture.example.org",EVENTLINK_SMART_NOTIFICATIONS_ENABLED:"1",
  EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS:JSON.stringify([{sourceId,sourceUrl:url,propertyId:"fixture-show"}])};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);configureWorkspaceDb(db);
 t.after(async()=>{
  for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;
  await admin.query(sql("UPDATE workspace_concert_sources SET enabled=0 WHERE id=?",sourceId));
 });
 const api=createNotificationController();
 const request=(cookie:string|null,method="GET",body?:unknown,origin?:string)=>new Request("https://eventlink.fixture.example.org/api/notifications",{
  method,headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{"content-type":"application/json"}),...(origin?{origin}:{})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})
 });
 const data=async(response:Response)=>{const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));assert.equal(result.ok,true);return result.data;};
 const a=await sessionFor(request(null),db),b=await sessionFor(request(null),db);
 t.after(async()=>{await deleteWorkspace(db,a.ownerId);await deleteWorkspace(db,b.ownerId);});
 const ca=a.setCookie!.split(";")[0],cb=b.setCookie!.split(";")[0];
 const initial=await data(await api.GET(request(ca)));
 assert.ok(isNotificationInbox(initial));assert.equal(initial.mode,"smart");assert.equal(initial.unreadCount,0);
 assert.ok(Object.values(initial.preferences!).every(p=>!p.enabled));
 const preference=(kind:string)=>({action:"preference",kind,consent:true,enabled:true});
 await data(await api.PATCH(request(ca,"PATCH",preference("ARTIST_CONCERT_NEW"))));
 await data(await api.PATCH(request(ca,"PATCH",{action:"artist",name:artist,enabled:true,consent:true})));
 await data(await api.PATCH(request(ca,"PATCH",preference("CONCERT_CANCELLED"))));
 await data(await api.PATCH(request(cb,"PATCH",preference("ARTIST_CONCERT_NEW"))));
 await data(await api.PATCH(request(cb,"PATCH",{action:"artist",name:artist+" other",enabled:true,consent:true})));
 // DB time after effective consent, not a fabricated prior fixture timestamp.
 const now=async()=> (await one<{at:string}>(db,"SELECT clock_timestamp() AS at"))!.at;
 const at=await now();
 t.after(()=>admin.query(sql("DELETE FROM workspace_quota WHERE bucket='retrieval:source-operations' AND period=?",at.slice(0,10))));
 const startDate=new Date(Date.parse(at)+14*86400000).toISOString(),endDate=new Date(Date.parse(startDate)+7200000).toISOString();
 await admin.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",sourceId,url,"event",at));
 const observe=async(when:string,cancelled=false)=>runConcertSync(db,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
  assert.equal(u,url);budget.useRead();return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC "+sourceId,
   startDate,endDate,identifier:{"@type":"PropertyValue",propertyID:"fixture-show",value:sourceId},
   performer:{"@type":"Person",name:artist},
   ...(cancelled?{eventStatus:"EventCancelled",offers:undefined}:{offers:{"@type":"Offer",name:"General",sku:"one",price:100000,priceCurrency:"VND",availability:"InStock"}})
  }),u,when);
 }}),{now:()=>when});
 const first=await observe(at);assert.equal(first.status,"success",JSON.stringify(first));
 const inbox=await data(await api.GET(request(ca)));
 assert.ok(isNotificationInbox(inbox));assert.equal(inbox.unreadCount,1);
 assert.equal(inbox.notifications[0].kind,"ARTIST_CONCERT_NEW");
 assert.equal((await data(await api.GET(request(cb)))).unreadCount,0);
 const eventId=inbox.notifications[0].eventId!;
 const catalog=await listConcerts(db,new Request("https://fixture.example.org/api/concerts?keyword="+sourceId),at);
 assert.equal(catalog.items[0]?.event.id,eventId);
 assert.equal((await one<{n:number}>(db,"SELECT count(*) AS n FROM workspace_concert_notice_snapshots WHERE source_id=?",sourceId))?.n,1);
 await addWatch(db,a.ownerId,{eventId,consent:true},await now());
 const next=await now();
 await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",next,sourceId));
 const second=await observe(next,true);assert.equal(second.status,"success",JSON.stringify(second));
 const mixed=await data(await api.GET(request(ca)));assert.ok(isNotificationInbox(mixed));
 assert.deepEqual(new Set(mixed.notifications.map(n=>n.kind)),new Set(["ARTIST_CONCERT_NEW","CONCERT_CANCELLED"]));
 const id=mixed.notifications[0].id;
 assert.equal((await api.PATCH(request(cb,"PATCH",{action:"read",id}))).status,404);
 assert.equal((await api.PATCH(request(ca,"PATCH",{action:"read",id},"https://attacker.example"))).status,403);
 assert.equal((await api.PATCH(request(ca,"PATCH",{...preference("PRICE_CHANGED"),ownerId:b.ownerId}))).status,400);
 const receipt=await data(await api.PATCH(request(ca,"PATCH",{action:"read",id})));
 assert.equal(applyInboxRead(mixed,receipt.notification).unreadCount,1);
 assert.equal((await data(await api.GET(request(ca)))).unreadCount,1);
 // Exact replay must not duplicate; incomplete batch must break continuity.
 await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",next,sourceId));
 const replay=await observe(next,true);assert.equal(replay.status,"success",JSON.stringify(replay));
 assert.equal((await data(await api.GET(request(ca)))).notifications.length,2);
 const gap=await now();await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",gap,sourceId));
 const failed=await runConcertSync(db,async()=>({sourceId,items:[],warnings:["SOURCE_UNAVAILABLE"],complete:false}),{now:()=>gap});
 assert.equal(failed.status,"failed");assert.ok(failed.warnings.includes("SOURCE_UNAVAILABLE"));
 assert.equal((await one<{continuous:number}>(db,"SELECT continuous FROM workspace_concert_notice_snapshots WHERE source_id=?",sourceId))?.continuous,0);
 const erased=await eraseWorkspaceRequest(new Request("https://eventlink.fixture.example.org/api/workspace",{method:"DELETE",
  headers:{cookie:ca,"content-type":"application/json"},body:JSON.stringify({consent:true})}),()=>db);
 assert.equal(erased.status,200);
 assert.equal((await data(await api.GET(request(ca)))).mode,"no_session");
 assert.equal((await one<{n:number}>(db,"SELECT count(*) AS n FROM workspace_notifications WHERE smart_owner_id=?",a.ownerId))?.n,0);
 assert.equal((await data(await api.GET(request(cb)))).mode,"smart");
});


test("isolated Neon: transactional queue survives process interruption and enforces lease, consent, expiry and exact-once inbox",
 {skip:!liveFile||!runtimeLoginFile||process.env.EVENTLINK_NEON_TEST_RUNTIME_ROLE!=="1",timeout:240_000},async t=>{
 const admin=fromNeon(readUrl(liveFile!));
 assert.equal((await one<{marker:string}>(admin,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-runtime-role-test");
 const db=restricted(admin),store=createNeonSmartNotificationStore(db);
 const sourceId="durable-"+crypto.randomUUID(),url="https://notice.fixture.example.org/"+sourceId,artist="Synthetic durable artist "+sourceId;
 const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"notice.fixture.example.org",EVENTLINK_SMART_NOTIFICATIONS_ENABLED:"1",
  EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS:JSON.stringify([{sourceId,sourceUrl:url,propertyId:"fixture-show"}])};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 const owners=Array.from({length:5},()=>crypto.randomUUID());
 const [eligible,revoked,expired,erased,late]=owners;
 const now=async()=> (await one<{at:string}>(db,"SELECT clock_timestamp() AS at"))!.at;
 const offset=(at:string,ms:number)=>new Date(Date.parse(at)+ms).toISOString();
 const started=await now();
 t.after(async()=>{
  for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;
  await admin.query(sql("UPDATE workspace_concert_sources SET enabled=0 WHERE id=?",sourceId));
  await admin.query(sql("DELETE FROM workspace_quota WHERE bucket='retrieval:source-operations' AND period=?",started.slice(0,10)));
  for(const owner of owners)await deleteWorkspace(db,owner);
 });
 for(const owner of owners)await db.query(sql("INSERT INTO workspace_sessions(id,created_at,expires_at) VALUES(?,?,?)",owner,started,offset(started,86400000)));
 const preference=(owner:string,enabled:boolean,at:string)=>store.setPreference(owner,{kind:"ARTIST_CONCERT_NEW",enabled,consent:true},at);
 const follow=(owner:string,at:string)=>store.setArtistFollow(owner,{name:artist,enabled:true,consent:true},at);
 for(const owner of [eligible,revoked,expired,erased]){
  await preference(owner,true,await now());await follow(owner,await now());
 }
 const observedAt=await now(),startDate=offset(observedAt,14*86400000),endDate=offset(startDate,7200000);
 await admin.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",sourceId,url,"event",observedAt));
 let handoffCommitted=false;
 const stopBeforeFanout:WorkspaceDb={dialect:"postgres",
  async query<T>(statement:Parameters<WorkspaceDb["query"]>[0]){
   if(handoffCommitted&&statement.sql.includes("workspace_concert_notice_queue"))throw new Error("Synthetic process interruption before dispatch");
   return db.query<T>(statement);
  },
  async batch(stmts){
   const result=await db.batch(stmts);
   if(stmts.some(s=>s.sql.includes("INSERT INTO workspace_concert_notice_queue"))){
    for(const table of ["workspace_events","workspace_evidence","workspace_offers","workspace_concert_meta","workspace_concert_observations","workspace_concert_notice_snapshots"])
     assert.ok(stmts.some(s=>s.sql.includes("INSERT INTO "+table)),table+" and candidate must commit in one transaction");
    handoffCommitted=true;
   }
   return result;
  }
 };
 const first=await runConcertSync(stopBeforeFanout,(s,o)=>collectConcertBatch(s,{...o,reader:async(u,budget)=>{
  assert.equal(u,url);budget.useRead();return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC "+sourceId,startDate,endDate,
   identifier:{"@type":"PropertyValue",propertyID:"fixture-show",value:sourceId},performer:{"@type":"Person",name:artist},
   offers:{"@type":"Offer",name:"General",sku:"one",price:100000,priceCurrency:"VND",availability:"InStock"}
  }),u,observedAt);
 }}),{now:()=>observedAt});
 assert.ok(handoffCommitted);assert.equal(first.status,"success",JSON.stringify(first));
 assert.ok(first.warnings.includes("SMART_NOTIFICATION_RETRY_PENDING"));
 assert.equal((await one<{continuous:number}>(db,"SELECT continuous FROM workspace_concert_notice_snapshots WHERE source_id=?",sourceId))?.continuous,1);
 type QueueRow={candidate_key:string;candidate_json:string;status:string;attempts:number;lease_token:string|null;lease_until:string|null};
 const job=()=>one<QueueRow>(db,"SELECT candidate_key,candidate_json,status,attempts,lease_token,lease_until FROM workspace_concert_notice_queue WHERE source_id=?",sourceId);
 const pending=await job();assert.ok(pending);assert.equal(pending.status,"pending");assert.equal(pending.attempts,0);
 const candidate=JSON.parse(pending.candidate_json) as NotificationCandidate;
 const recipients=()=>db.query<{owner:string}>(sql("SELECT smart_owner_id AS owner FROM workspace_notifications WHERE smart_candidate_key=? ORDER BY smart_owner_id",candidate.key));
 assert.equal((await recipients()).rows.length,0);
 // All eligibility is re-evaluated at durable retry, not frozen in queue payload.
 await preference(revoked,false,await now());
 await db.query(sql("UPDATE workspace_sessions SET expires_at=? WHERE id=?",await now(),expired));
 await deleteWorkspace(db,erased);
 await preference(late,true,await now());await follow(late,await now());
 // Withdraw exact source approval; retry must not claim or fan out.
 process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS="[]";
 await drainConcertNoticeQueue(db,store,()=>observedAt);
 assert.equal((await job())?.attempts,0);
 process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS=env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS;
 let leaseCommitted=false;
 const stopAfterClaim:WorkspaceDb={dialect:"postgres",batch:stmts=>db.batch(stmts),
  async query<T>(statement:Parameters<WorkspaceDb["query"]>[0]){
   const result=await db.query<T>(statement);
   if(statement.sql.includes("SET status='leased'")&&result.rows.length){
    leaseCommitted=true;throw new Error("Synthetic process interruption after durable claim");
   }
   return result;
  }
 };
 const claimAt=await now();
 await assert.rejects(drainConcertNoticeQueue(stopAfterClaim,store,()=>claimAt),/Synthetic process interruption/);
 assert.ok(leaseCommitted);
 const leased=await job();assert.equal(leased?.status,"leased");assert.equal(leased?.attempts,1);
 assert.ok(leased?.lease_token&&leased.lease_until);
 const recoveryAt=offset(leased.lease_until,10);
 // Old token cannot insert after its fence expires.
 await assert.rejects(store.enqueueEligible(candidate,recoveryAt,{token:leased.lease_token}),/lease no longer valid/);
 assert.equal((await recipients()).rows.length,0);
 // A new worker commits the inbox but loses its acknowledgement and dies.
 // Block both acknowledgement and failure-state write, leaving its actual lease.
 const stopAfterFanout:WorkspaceDb={dialect:"postgres",batch:stmts=>db.batch(stmts),
  async query<T>(statement:Parameters<WorkspaceDb["query"]>[0]){
   if(statement.sql.includes("workspace_concert_notice_queue")&&
     (statement.sql.includes("SET status='done'")||statement.sql.includes("SET status=?")))
    throw new Error("Synthetic interruption after in-app commit");
   return db.query<T>(statement);
  }
 };
 await assert.rejects(drainConcertNoticeQueue(stopAfterFanout,store,()=>recoveryAt),/Synthetic interruption/);
 const lostAck=await job();assert.equal(lostAck?.status,"leased");assert.equal(lostAck?.attempts,2);
 assert.ok(lostAck?.lease_token&&lostAck.lease_until);assert.notEqual(lostAck.lease_token,leased.lease_token);
 assert.deepEqual((await recipients()).rows,[{owner:eligible}]);
 const finalAt=offset(lostAck.lease_until,10);
 // Multiple replacement processes share the real PostgreSQL claim/fanout fence.
 // The regular idle cron path also drains without source fetch or quota reservation.
 const idle=()=>runConcertSync(fromNeon(readUrl(runtimeLoginFile!)),async()=>{throw new Error("No source should be fetched on idle retry");},{now:()=>finalAt});
 const recovered=await Promise.all([idle(),idle()]);
 assert.ok(recovered.every(r=>r.status==="idle"&&r.claimed===0&&!r.warnings.includes("SMART_NOTIFICATION_RETRY_PENDING")),JSON.stringify(recovered));
 const completed=await job();assert.equal(completed?.status,"done");assert.equal(completed?.attempts,3);assert.equal(completed?.lease_token,null);
 assert.deepEqual((await recipients()).rows,[{owner:eligible}]);
 assert.equal((await store.list(eligible)).notifications.length,1);
});
