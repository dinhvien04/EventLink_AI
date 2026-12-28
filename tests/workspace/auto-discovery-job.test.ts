import assert from "node:assert/strict";
import { test } from "node:test";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { createAutoDiscoveryCron,runAutoDiscovery,DISCOVERY_MAX_ATTEMPTS } from "../../src/server/auto-discovery/job.ts";
import { discoveryPlan } from "../../src/server/auto-discovery/plan.ts";
import type { DiscoveryCompletion } from "../../src/server/auto-discovery/port.ts";
import type { DiscoveryTask } from "../../src/server/auto-discovery/plan.ts";

import {createDiscoveryStore} from "../../src/server/db/discovery/store.ts";
const fixtureStore=createDiscoveryStore;
const init=createDiscoveryStore;
const start="2026-12-27T23:00:00.000Z",day="2026-12-28";
const empty={observations:[],warnings:[],partial:false} satisfies DiscoveryCompletion;

test("cron seeds at Vietnam 06:00, re-entry does not duplicate jobs, bounded drain and cold retry",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());let store=init(db);
 let now="2026-12-27T22:59:59.000Z",calls=0;
 const retriever={ready:()=>true,async retrieve(_task:DiscoveryTask){void _task;calls++;return calls===1?{...empty,partial:true,warnings:["SEARCH_UNAVAILABLE"],retryAfterMs:600_000}:empty;}};
 assert.equal((await runAutoDiscovery(store,retriever,()=>now)).seeded,0);
 now=start;
 const first=await runAutoDiscovery(store,retriever,()=>now);
 assert.equal(first.seeded,8);assert.equal(first.claimed,8);assert.equal(first.retry,1);assert.equal(first.complete,7);
 const pending=db.sqlite.prepare("SELECT available_at FROM workspace_event_discovery_jobs WHERE last_error='DISCOVERY_PARTIAL_RETRY'").get();
 assert.equal(pending?.available_at,"2026-12-27T23:10:00.000Z");
 // A new adapter instance sees the same persisted work, not in-memory state.
 store=fixtureStore(db);now="2026-12-27T23:10:00.000Z";
 const second=await runAutoDiscovery(store,retriever,()=>now);
 assert.equal(second.seeded,0);assert.equal(second.claimed,1);
 for(let i=0;i<4;i++)await runAutoDiscovery(store,retriever,()=>now);
 assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM workspace_event_discovery_jobs WHERE status='done'").get()?.n,8);
 assert.equal(calls,9);
});

test("expired lease recovery fences old worker acknowledgement; same stable job never completes twice",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const store=init(db);
 await store.seedDay(day,discoveryPlan(day).slice(0,1),start);
 const old=await store.claimDue(start,"2026-12-27T23:02:00.000Z",DISCOVERY_MAX_ATTEMPTS);
 assert.ok(old);
 const replacement=await fixtureStore(db).claimDue("2026-12-27T23:03:00.000Z","2026-12-27T23:05:00.000Z",DISCOVERY_MAX_ATTEMPTS);
 assert.ok(replacement);assert.equal(replacement.key,old.key);assert.equal(replacement.attempts,2);
 assert.equal(await store.commit(old,empty,"2026-12-27T23:03:00.000Z"),false);
 assert.equal(await store.commit(replacement,empty,"2026-12-27T23:03:00.000Z"),true);
 assert.equal(await store.commit(replacement,empty,"2026-12-27T23:03:00.000Z"),false);
 assert.equal(await store.claimDue("2026-12-27T23:03:00.000Z","2026-12-27T23:05:00.000Z",DISCOVERY_MAX_ATTEMPTS),null);
});

test("cron refuses disabled/unauthenticated/missing durable storage before any provider call",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const secret="SYNTHETIC_CRON_SECRET_LONG_ENOUGH_1234";
 let dbCalls=0,retrieval=0;
 const request=(auth?:string)=>new Request("https://fixture.example.org/api/events/cron",{headers:auth?{authorization:auth}:{}});
 const deps={db:()=>{dbCalls++;return db;},store:()=>null,retriever:()=>{retrieval++;return {ready:()=>true,retrieve:async()=>empty};}};
 assert.equal((await createAutoDiscoveryCron({...deps,env:()=>({})})(request())).status,503);
 const enabled=createAutoDiscoveryCron({...deps,env:()=>({EVENTLINK_VN_DISCOVERY_ENABLED:"1",CRON_SECRET:secret})});
 assert.equal((await enabled(request())).status,401);
 assert.equal(dbCalls,0);
 assert.equal((await enabled(request("Bearer "+secret))).status,503);
 assert.equal(dbCalls,1);assert.equal(retrieval,0);
});

test("exhausted expired lease is moved to dead-letter and not reclaimed",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const store=init(db);
 await store.seedDay(day,discoveryPlan(day).slice(0,1),start);
 const leased=await store.claimDue(start,"2026-12-27T23:02:00.000Z",DISCOVERY_MAX_ATTEMPTS);
 assert.ok(leased);
 db.sqlite.prepare("UPDATE workspace_event_discovery_jobs SET attempts=4 WHERE local_day=? AND task_key=?").run(day,leased.key);
 assert.equal(await store.claimDue("2026-12-27T23:03:00.000Z","2026-12-27T23:05:00.000Z",DISCOVERY_MAX_ATTEMPTS),null);
 assert.deepEqual({...await store.health?.()},{pending:0,dead:1});
 assert.equal(await store.commit(leased,empty,"2026-12-27T23:03:00.000Z"),false);
});
