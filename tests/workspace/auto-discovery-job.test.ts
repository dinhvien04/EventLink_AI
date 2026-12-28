import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { createAutoDiscoveryCron,runAutoDiscovery,DISCOVERY_MAX_ATTEMPTS } from "../../src/server/auto-discovery/job.ts";
import { discoveryPlan } from "../../src/server/auto-discovery/plan.ts";
import type { AutoDiscoveryStore,DiscoveryCompletion,DiscoveryLease } from "../../src/server/auto-discovery/port.ts";
import type { DiscoveryTask } from "../../src/server/auto-discovery/plan.ts";

/** SYNTHETIC SQL contract fixture. Real SQLite transactions and fences; this
 * is deliberately not a production adapter or a Neon schema proposal. */
function fixtureStore(db:SqliteWorkspace):AutoDiscoveryStore{
 const sql=db.sqlite;
 const live=(job:DiscoveryLease,now:string)=>sql.prepare("SELECT 1 FROM fixture_discovery_jobs WHERE day=? AND task_key=? AND status='leased' AND lease_token=? AND lease_until>? AND expires_at>?").get(job.day,job.key,job.token,now,now);
 const finish=(job:DiscoveryLease,status:string,availableAt:string,warning:string|null,now:string)=>Number(sql.prepare("UPDATE fixture_discovery_jobs SET status=?,available_at=?,last_error=?,lease_token=NULL,lease_until=NULL WHERE day=? AND task_key=? AND status='leased' AND lease_token=? AND lease_until>?").run(status,availableAt,warning,job.day,job.key,job.token,now).changes)>0;
 return {
  async seedDay(day,tasks,now){
   let n=0;
   for(const task of tasks)n+=Number(sql.prepare("INSERT INTO fixture_discovery_jobs(day,task_key,expires_at,available_at) VALUES(?,?,?,?) ON CONFLICT(day,task_key) DO NOTHING").run(day,task.key,task.expiresAt,now).changes);
   return n;
  },
  async claimDue(now,leaseUntil,maxAttempts){
   sql.prepare("UPDATE fixture_discovery_jobs SET status='dead',last_error='EXPIRED_OR_EXHAUSTED' WHERE status IN('pending','leased') AND (lease_until IS NULL OR lease_until<=?) AND (expires_at<=? OR attempts>=?)").run(now,now,maxAttempts);
   return sql.prepare(`UPDATE fixture_discovery_jobs SET status='leased',attempts=attempts+1,lease_token=?,lease_until=? WHERE (day,task_key)=(
    SELECT day,task_key FROM fixture_discovery_jobs WHERE status IN('pending','leased') AND available_at<=? AND expires_at>? AND attempts<? AND (lease_until IS NULL OR lease_until<=?) ORDER BY available_at,day,task_key LIMIT 1)
    RETURNING day,task_key AS key,lease_token AS token,lease_until AS leaseUntil,attempts`).get(crypto.randomUUID(),leaseUntil,now,now,maxAttempts,now) as unknown as DiscoveryLease??null;
  },
  async commit(job,result,now){
   sql.exec("BEGIN IMMEDIATE");
   try{
    if(!live(job,now)||result.observations.some(o=>o.permissions.some(p=>p.expiresAt<=now))){sql.exec("ROLLBACK");return false;}
    for(const o of result.observations)sql.prepare("INSERT INTO fixture_discovery_observations VALUES(?,?,?) ON CONFLICT(event_id) DO UPDATE SET observed_at=excluded.observed_at,payload=excluded.payload WHERE fixture_discovery_observations.observed_at<=excluded.observed_at").run(o.event.id,o.observedAt,JSON.stringify(o));
    if(!finish(job,"done",now,null,now)){sql.exec("ROLLBACK");return false;}
    sql.exec("COMMIT");return true;
   }catch(e){sql.exec("ROLLBACK");throw e;}
  },
  async retry(job,available,warning,now){return finish(job,"pending",available,warning,now);},
  async dead(job,warning,now){return finish(job,"dead",now,warning,now);},
 };
}
function init(db:SqliteWorkspace){db.sqlite.exec(readFileSync("tests/workspace/fixtures/auto-discovery-sqlite.sql","utf8"));return fixtureStore(db);}
const start="2026-12-27T23:00:00.000Z",day="2026-12-28";
const empty={observations:[],warnings:[],partial:false} satisfies DiscoveryCompletion;

test("cron seeds at Vietnam 06:00, re-entry does not duplicate jobs, bounded drain and cold retry",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());let store=init(db);
 let now="2026-12-27T22:59:59.000Z",calls=0;
 const retriever={ready:()=>true,async retrieve(_task:DiscoveryTask){void _task;calls++;return calls===1?{...empty,partial:true,warnings:["SEARCH_UNAVAILABLE"],retryAfterMs:600_000}:empty;}};
 assert.equal((await runAutoDiscovery(store,retriever,()=>now)).seeded,0);
 now=start;
 const first=await runAutoDiscovery(store,retriever,()=>now);
 assert.equal(first.seeded,8);assert.equal(first.claimed,2);assert.equal(first.retry,1);assert.equal(first.complete,1);
 const pending=db.sqlite.prepare("SELECT available_at FROM fixture_discovery_jobs WHERE last_error='DISCOVERY_PARTIAL_RETRY'").get();
 assert.equal(pending?.available_at,"2026-12-27T23:10:00.000Z");
 // A new adapter instance sees the same persisted work, not in-memory state.
 store=fixtureStore(db);now="2026-12-27T23:10:00.000Z";
 const second=await runAutoDiscovery(store,retriever,()=>now);
 assert.equal(second.seeded,0);assert.equal(second.claimed,2);
 for(let i=0;i<4;i++)await runAutoDiscovery(store,retriever,()=>now);
 assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM fixture_discovery_jobs WHERE status='done'").get()?.n,8);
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
 const request=(auth?:string)=>new Request("https://fixture.example.org/api/events/discovery/cron",{headers:auth?{authorization:auth}:{}});
 const deps={db:()=>{dbCalls++;return db;},store:()=>null,retriever:()=>{retrieval++;return {ready:()=>true,retrieve:async()=>empty};}};
 assert.equal((await createAutoDiscoveryCron({...deps,env:()=>({})})(request())).status,503);
 const enabled=createAutoDiscoveryCron({...deps,env:()=>({AUTO_DISCOVERY_CRON_ENABLED:"1",CRON_SECRET:secret})});
 assert.equal((await enabled(request())).status,401);
 assert.equal(dbCalls,0);
 assert.equal((await enabled(request("Bearer "+secret))).status,503);
 assert.equal(dbCalls,1);assert.equal(retrieval,0);
});
