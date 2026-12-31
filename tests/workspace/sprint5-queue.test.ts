import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {createAutoDiscoveryCron} from "../../src/server/auto-discovery/job.ts";
import {createDiscoveryStore} from "../../src/server/db/discovery/store.ts";
import {createAutoRetriever} from "../../src/server/auto-discovery/retrieve.ts";
import {discoveryPlan} from "../../src/server/auto-discovery/plan.ts";
import {fixtureEvent,fixturePage,official,FIXTURE_TIME as now} from "../events/fixtures.ts";
import {catalogEventStatements} from "../../src/server/db/catalog.ts";
import {EventService} from "../../src/server/events/service.ts";
import {configuredTrust} from "../../src/server/events/extraction.ts";

const url=official+"/detail",day="2026-12-28",expiresAt="2027-03-01T00:00:00.000Z";
const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:new URL(url).hostname,
  EVENTLINK_VN_DISCOVERY_ENABLED:"1",CRON_SECRET:"fixture".repeat(6),
  EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS:JSON.stringify([{provider:"tavily",permissionRef:"fixture",scope:"scheduled_search",expiresAt}]),
  EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:JSON.stringify([{origin:new URL(url).origin,pathPrefix:"/event/",allowQuery:false,
    permissionRef:"fixture",scope:"scheduled_read_store_display",expiresAt}])};
const providers=[{name:"tavily" as const,async search(){
  return [{url,title:"fixture",snippet:"",provider:"tavily" as const,retrievedAt:now}];
}}];
function retrieval(db:SqliteWorkspace,eventStatus?:string|string[]){
  return createAutoRetriever(db,env,()=>now,{providers,reader:async()=>fixturePage(fixtureEvent({eventStatus}),url,now)});
}
const migration=readFileSync("migrations/neon/0010_discovery_review.sql","utf8");

test("cron stages a unique direct candidate, with no published ticket or catalog write",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  db.sqlite.exec(migration);
  const cron=createAutoDiscoveryCron({db:()=>db,env:()=>env,clock:()=>now,retriever:()=>retrieval(db)});
  const req=new Request("https://fixture.invalid/cron",{headers:{authorization:"Bearer "+env.CRON_SECRET}});
  assert.equal((await cron(req)).status,200);
  const rows=db.sqlite.prepare("SELECT * FROM workspace_discovery_review").all();
  assert.equal(rows.length,1);
  assert.equal(rows[0].confidence,"DIRECT");
  assert.equal(rows[0].decision,"PENDING");
  assert.equal(rows[0].reason,"NEW");
  assert.doesNotMatch(String(rows[0].facts_json),/offers|price|ticket|snippet|description/i);
  assert.equal(db.sqlite.prepare("SELECT count(*) n FROM workspace_events").get()?.n,0);
  assert.equal(db.sqlite.prepare("SELECT count(*) n FROM workspace_event_discovery_jobs WHERE status='done'").get()?.n,8);
});

test("changed venue and cancellation are review cases, never silent overwrites, rollback fences retries",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  const tasks=discoveryPlan(day);
  const store=createDiscoveryStore(db,env,{reviewOnly:true});
  await store.seedDay(day,tasks.slice(0,2),now);
  const proposed=await retrieval(db).retrieve(tasks[0]);
  const prior={...proposed.observations[0].event,venue:"Original hall"};
  await db.batch(catalogEventStatements(prior,now));
  const claim=()=>store.claimDue(now,"2026-12-28T02:02:00.000Z",4);
  const first=await claim();assert.ok(first);
  await assert.rejects(store.commit(first,proposed,now));
  db.sqlite.exec(migration);
  assert.equal(await store.commit(first,proposed,now),true);
  assert.equal(await store.commit(first,proposed,now),false);
  const second=await claim();assert.ok(second);
  const cancelled=await retrieval(db,"EventCancelled").retrieve(tasks[1]);
  assert.equal(await store.commit(second,cancelled,now),true);
  assert.deepEqual(db.sqlite.prepare("SELECT reason FROM workspace_discovery_review ORDER BY reason").all().map(x=>x.reason),["CHANGE","PAUSE"]);
  assert.equal(db.sqlite.prepare("SELECT venue FROM workspace_events").get()?.venue,prior.venue);
  const invalid=await retrieval(db,["EventScheduled","EventPostponed"]).retrieve(tasks[0]);
  assert.equal(invalid.observations.length,0);
});

test("an explicit postponement is absent from live results and leads",async()=>{
  const service=new EventService({providers,trust:configuredTrust(env),now:()=>Date.parse(now),
    reader:async()=>fixturePage(fixtureEvent({eventStatus:"https://schema.org/EventPostponed"}),url,now)});
  const result=await service.searchEvents({locale:"vi",city:"Hanoi"});
  assert.equal(result.events.length,0);
  assert.ok(!result.discoveryLeads?.some(x=>x.url===url));
});
