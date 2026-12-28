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
import { createNotificationController } from "../../src/server/notifications/controller.ts";
import { isNotificationInbox, applyInboxRead } from "../../src/lib/notifications.ts";

const liveFile=process.env.EVENTLINK_NEON_TEST_URL_FILE;
// Effective grants on the actual Neon HTTP driver, with an isolated admin's
// transaction-local role switch; no separate LOGIN/password provisioned.
function restricted(admin:WorkspaceDb):WorkspaceDb {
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
 "workspace_artist_subscriptions","workspace_smart_notification_preferences","workspace_concert_notice_snapshots"
];
test("isolated Neon: restricted runtime role, concert sync, owner isolation and append-only history",
 {skip:!liveFile||process.env.EVENTLINK_NEON_TEST_RUNTIME_ROLE!=="1",timeout:120_000},async t=>{
 const admin=fromNeon(readFileSync(liveFile!,"utf8").trim());
 // A distinct, manually provisioned marker is required before every write.
 assert.equal((await one<{marker:string}>(admin,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-runtime-role-test");
 const db=restricted(admin);
 const permissions=await one<{role:string;dangerous:boolean}>(db,`SELECT current_user AS role,
  (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR pg_has_role(current_user,'neon_superuser','MEMBER')
   OR has_schema_privilege(current_user,'public','CREATE') OR has_database_privilege(current_user,current_database(),'CREATE')) AS dangerous
  FROM pg_roles WHERE rolname=current_user`);
 assert.deepEqual(permissions,{role:"eventlink_runtime",dangerous:false});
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
 const admin=fromNeon(readFileSync(liveFile!,"utf8").trim());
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
