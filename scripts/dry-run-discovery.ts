/** Deterministic local rehearsal. No process.env, live providers, network reader or external DB. */
import { readFileSync } from "node:fs";
import { createAutoRetriever } from "../src/server/auto-discovery/retrieve.ts";
import { discoveryPlan } from "../src/server/auto-discovery/plan.ts";
import { DISCOVERY_MAX_ATTEMPTS, runAutoDiscovery } from "../src/server/auto-discovery/job.ts";
import { createDiscoveryStore } from "../src/server/db/discovery/store.ts";
import { rows, one } from "../src/server/db/client.ts";
import { SqliteWorkspace } from "../tests/workspace/sqlite-adapter.ts";
import { FIXTURE_TIME, fixturePage, fixtureEvent } from "../tests/events/fixtures.ts";

const origin="https://organizer.fixture.example.org";
const url=origin+"/event/demo", expiresAt="2027-02-01T00:00:00.000Z";
const env={
  EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:new URL(origin).hostname,
  EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS:JSON.stringify(["tavily","exa"].map(provider=>({
    provider,permissionRef:"SYNTHETIC_PROVIDER",scope:"scheduled_search",expiresAt}))),
  EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:JSON.stringify([{origin,pathPrefix:"/event/",allowQuery:false,
    permissionRef:"SYNTHETIC_SOURCE",scope:"scheduled_read_store_display",expiresAt}]),
};

export async function dryRunDiscovery(multiple=false) {
  const db=new SqliteWorkspace();
  try {
    db.sqlite.exec(readFileSync("migrations/neon/0010_discovery_review.sql","utf8"));
    let now=FIXTURE_TIME;
    const clock=()=>now;
    const [ok,broken]=discoveryPlan(now.slice(0,10));
    const calls={tavily:0,exa:0,reads:0};
    const worker=createAutoRetriever(db,env,clock,{
      providers:[
        {name:"exa",async search(){calls.exa++;return [];}},
        {name:"tavily",async search(q){
          calls.tavily++;
          if(q.query===broken.query.query) throw Error("synthetic transient failure");
          if(q.query!==ok.query.query) return [];
          const hit={url,title:"SYNTHETIC fixture",snippet:"fixture only",retrievedAt:clock(),provider:"tavily" as const};
          return [hit,hit];
        }},
      ],
      reader:async (address,budget)=>{
        calls.reads++;
        budget.useRead();
        const second=fixtureEvent({"@type":"MusicEvent",url,startDate:"2027-01-11T10:00:00+07:00",endDate:"2027-01-11T12:00:00+07:00"});
        return fixturePage(multiple ? [fixtureEvent({"@type":"MusicEvent",url}),second] : fixtureEvent(),address,clock());
      },
    });
    const store=createDiscoveryStore(db,env,{reviewOnly:true});
    const [first]=await Promise.all([worker.retrieve(ok),worker.retrieve({...ok})]);
    const concurrent={...calls};
    const runs=[];
    for(let i=0;i<DISCOVERY_MAX_ATTEMPTS;i++){
      runs.push(await runAutoDiscovery(store,worker,clock));
      now=new Date(Date.parse(now)+600000).toISOString();
    }
    const replay=await runAutoDiscovery(store,worker,clock);
    const deadLetters=await rows<{attempts:number;code:string;jobs:number}>(db,`SELECT attempts,last_error AS code,COUNT(*) AS jobs
      FROM workspace_event_discovery_jobs WHERE status='dead' GROUP BY attempts,last_error`);
    const pending=await rows<{reason:string;confidence:string;decision:string}>(db,"SELECT reason,confidence,decision FROM workspace_discovery_review");
    const catalog=await one<{n:number}>(db,"SELECT COUNT(*) AS n FROM workspace_events");
    return {mode:"OFFLINE_FIXTURE",concurrent,calls,observations:first.observations.length,
      runs:runs.map(({seeded,claimed,complete,retry,dead})=>({seeded,claimed,complete,retry,dead})),
      replayClaimed:replay.claimed,health:replay.health,warnings:replay.warnings,
      deadLetters,pending,catalogRows:catalog?.n};
  } finally { db.close(); }
}

if(import.meta.main) console.log(JSON.stringify(await dryRunDiscovery(),null,2));
