import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { fromNeon } from "../../src/server/db/neon.ts";
import { one, sql, type QueryResult, type WorkspaceDb } from "../../src/server/db/client.ts";
import { reserveAssistantInference, deleteWorkspace } from "../../src/server/db/session.ts";
import { runConcertSync } from "../../src/server/db/concerts/sync.ts";
import { listConcerts, concertHistory } from "../../src/server/db/concerts/catalog.ts";
import { addWatch, listWatches, listNotifications, markNotificationRead, runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { addSession, eventFixture, officialEvidence, T0, tick } from "./fixtures.ts";

const liveFile=process.env.EVENTLINK_NEON_TEST_URL_FILE;
const tables=[
 "workspace_events","workspace_evidence","workspace_offers","workspace_sessions",
 "workspace_watch_targets","workspace_watches","workspace_watch_changes","workspace_notifications",
 "workspace_impact","workspace_quota","workspace_concert_sources","workspace_concert_runs",
 "workspace_concert_meta","workspace_concert_observations"
];
test("isolated Neon: restricted runtime role, concert sync, owner isolation and append-only history",
 {skip:!liveFile||process.env.EVENTLINK_NEON_TEST_RUNTIME_ROLE!=="1",timeout:120_000},async t=>{
 const admin=fromNeon(readFileSync(liveFile!,"utf8").trim());
 // A distinct, manually provisioned marker is required before every write.
 assert.equal((await one<{marker:string}>(admin,"SELECT marker FROM workspace_neon_test_guard LIMIT 1"))?.marker,"workspace-runtime-role-test");
 // SET LOCAL ROLE explicitly tests effective grants with an administrator's
 // connection; this is not proof of a separate pooled runtime login.
 const db:WorkspaceDb={dialect:"postgres",
  async query<T>(s:Parameters<WorkspaceDb["query"]>[0]){
   return (await admin.batch([sql("SET LOCAL ROLE eventlink_runtime"),s]))[1] as QueryResult<T>;
  },
  async batch(stmts){return (await admin.batch([sql("SET LOCAL ROLE eventlink_runtime"),...stmts])).slice(1);}
 };
 const permissions=await one<{role:string;dangerous:boolean}>(db,`SELECT current_user AS role,
  (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR pg_has_role(current_user,'neon_superuser','MEMBER')
   OR has_schema_privilege(current_user,'public','CREATE') OR has_database_privilege(current_user,current_database(),'CREATE')) AS dangerous
  FROM pg_roles WHERE rolname=current_user`);
 assert.deepEqual(permissions,{role:"eventlink_runtime",dangerous:false});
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
 const original=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(original===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=original;});
 const url="https://organizer.fixture.example.org/runtime-test",sourceId="runtime-role-fixture";
 const eventId="event_"+"a".repeat(24),offerId="offer_"+"b".repeat(24);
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
 assert.equal((await listConcerts(db,req(),clock)).items.length,1);
 assert.deepEqual((await concertHistory(db,req("?offerId="+offerId),eventId,clock)).observations.map(x=>x.priceMin),[50000,60000]);
 // Retry at the same timestamp must not duplicate the observation.
 await db.query(sql("UPDATE workspace_concert_sources SET next_sync_at=? WHERE id=?",clock,sourceId));
 assert.equal((await runConcertSync(db,collector,{now:()=>clock})).saved,1);
 assert.equal((await concertHistory(db,req("?offerId="+offerId),eventId,clock)).observations.length,2);
 const a=crypto.randomUUID(),b=crypto.randomUUID();
 await addSession(db,a,clock);await addSession(db,b,clock);
 assert.equal(await reserveAssistantInference(db,a,clock),true);
 await addWatch(db,a,{eventId,offerId,consent:true},clock);
 await addWatch(db,b,{eventId,offerId,consent:true},clock);
 const release=tick(7);
 const evidence=(at:string)=>[{...officialEvidence(at),url}];
 await runWatchScheduler(db,async()=>({status:"UPCOMING_RELEASE",checkedAt:clock,releaseAt:release,evidence:evidence(clock)}),{now:()=>clock,maxChecks:1});
 await runWatchScheduler(db,async()=>({status:"ON_SALE_UNVERIFIED",checkedAt:release,releaseAt:release,evidence:evidence(release)}),{now:()=>release,maxChecks:1});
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
