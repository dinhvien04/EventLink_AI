import {stageReview} from "./review.ts";
import {isDiscoveryVisible} from "../../../lib/event-lifecycle.ts";
import { configuredTrust, trusted } from "../../events/extraction.ts";
import { discoveryPermissions } from "../../auto-discovery/permissions.ts";
import type { AutoDiscoveryStore, DiscoveryLease, DiscoveryObservation } from "../../auto-discovery/port.ts";
import { sql,one,type WorkspaceDb,type SqlValue,type Statement } from "../client.ts";
import { catalogEventStatements,reserveCatalogIngest,fresh } from "../catalog.ts";
import { canonicalUrl } from "../../search/url.ts";

const live="local_day=? AND task_key=? AND status='leased' AND lease_token=? AND lease_until>? AND expires_at>?";
const args=(job:DiscoveryLease,now:string):SqlValue[]=>[job.day,job.key,job.token,now,now];
const assertion=(db:WorkspaceDb,predicate:string,...params:SqlValue[])=>sql(
 db.dialect==="postgres" ? "SELECT CAST(CASE WHEN ("+predicate+") THEN '1' ELSE 'discovery_fence' END AS INTEGER)" :
 "SELECT CASE WHEN ("+predicate+") THEN 1 ELSE json_extract('discovery_fence','$') END",...params);
const checkWarning=(value:string)=>/^[A-Z][A-Z0-9_]{0,79}$/.test(value)?value:"DISCOVERY_RETRY";

/** One canonical durable queue and catalog. Only insert new, directly evidenced
 * events; ambiguous occurrences or existing catalog identities are reviewed
 * by the operator/collector, not overwritten by broad discovery. */
export function createDiscoveryStore(db:WorkspaceDb,env:Record<string,string|undefined>=process.env,options:{reviewOnly?:boolean}={}):AutoDiscoveryStore {
 const trust=configuredTrust(env);
 const permission=discoveryPermissions(env,trust);
 const hasFence=(job:DiscoveryLease,now:string)=>one(db,"SELECT 1 FROM workspace_event_discovery_jobs WHERE "+live,...args(job,now));
 function validate(obs:DiscoveryObservation,now:string){
  const event=obs.event,url=canonicalUrl(event.officialUrl);
  if(!url||url!==event.officialUrl||!event.startsAt||event.offers.length||
   !fresh(obs.observedAt,now,120_000)||!event.evidence.some(e=>e.url===url&&e.claim==="event_identity"&&trusted(e.sourceType)&&e.sourceType===trust.sourceType(url)&&fresh(e.retrievedAt,now,120_000)))return false;
  return event.evidence.every(e=>{
   const grant=permission.source(e.url,now);
   return !!grant&&obs.permissions.some(p=>p.url===e.url&&p.permissionRef===grant.permissionRef&&p.expiresAt===grant.expiresAt&&p.expiresAt>now);
  });
 }
 async function commit(job:DiscoveryLease,result:import("../../auto-discovery/port.ts").DiscoveryCompletion,now:string,retry=true):Promise<boolean>{
   if(!await hasFence(job,now))return false;
   const statements:Statement[]=[assertion(db,"EXISTS(SELECT 1 FROM workspace_event_discovery_jobs WHERE "+live+(db.dialect==="postgres"?" FOR UPDATE":"")+")",...args(job,now))];
   const seen=new Set<string>(),urls=new Set<string>();
   let saved=0;
   for(const obs of result.observations.slice(0,12)){
    if(!validate(obs,now))throw Error("DISCOVERY_PERMISSION_MISSING");
    const event=obs.event,url=event.officialUrl!;
    if(!options.reviewOnly){
     if(obs.identityConflict||seen.has(event.id)||urls.has(url))continue;
     seen.add(event.id);urls.add(url);
    }
    // stageReview has a unique revision per set of facts, including start time.
    // The collector or reviewed import owns existing identities and observations.
    const where="id=? OR official_url=? OR (starts_at=? AND workspace_catalog_fold(title)=workspace_catalog_fold(?) AND workspace_catalog_fold(city)=workspace_catalog_fold(?) AND workspace_catalog_fold(venue)=workspace_catalog_fold(?))";
    const identity:SqlValue[]=[event.id,url,event.startsAt,event.title,event.city,event.venue];
    if(!isDiscoveryVisible(event,Date.parse(now)))continue;
    if(options.reviewOnly){
     const entry=await stageReview(db,job,obs,where,identity,now);
     if(entry)statements.push(entry);
     continue;
    }
    if(obs.scheduleState && obs.scheduleState!=="EventScheduled")continue;
    if(await one(db,"SELECT id FROM workspace_events WHERE "+where+" LIMIT 1",...identity)||await one(db,"SELECT id FROM workspace_concert_sources WHERE url=? LIMIT 1",url))continue;
    await reserveCatalogIngest(db,now);
    statements.push(assertion(db,"NOT EXISTS(SELECT 1 FROM workspace_events WHERE "+where+") AND NOT EXISTS(SELECT 1 FROM workspace_concert_sources WHERE url=?)",...identity,url),...catalogEventStatements(event,now));saved++;
   }
   statements.push(sql("UPDATE workspace_event_discovery_jobs SET status='done',lease_token=NULL,lease_until=NULL,finished_at=?,saved=?,last_error=? WHERE "+live,now,saved,result.partial?"DISCOVERY_PARTIAL":null,...args(job,now)));
   try{const results=await db.batch(statements);return results.at(-1)?.changes===1;}
   catch(error){if(!await hasFence(job,now))return false;if(retry)return commit(job,result,now,false);throw error;}
 }
 return {
  async seedDay(day,tasks,now){
   const results=await db.batch(tasks.map(task=>sql("INSERT INTO workspace_event_discovery_jobs(local_day,task_key,available_at,expires_at) VALUES(?,?,?,?) ON CONFLICT(local_day,task_key) DO NOTHING",day,task.key,now,task.expiresAt)));
   return results.reduce((n,r)=>n+r.changes,0);
  },
  async claimDue(now,leaseUntil,maxAttempts){
   await db.query(sql("UPDATE workspace_event_discovery_jobs SET status='dead',lease_token=NULL,lease_until=NULL,finished_at=?,last_error='EXPIRED_OR_EXHAUSTED' WHERE status IN ('pending','leased') AND (lease_until IS NULL OR lease_until<=?) AND (expires_at<=? OR attempts>=?)",now,now,now,maxAttempts));
   const lock=db.dialect==="postgres"?" FOR UPDATE SKIP LOCKED":"";
   return one<DiscoveryLease>(db,`UPDATE workspace_event_discovery_jobs SET status='leased',attempts=attempts+1,lease_token=?,lease_until=?
    WHERE (local_day,task_key)=(SELECT local_day,task_key FROM workspace_event_discovery_jobs WHERE status IN ('pending','leased') AND available_at<=? AND expires_at>? AND attempts<? AND (lease_until IS NULL OR lease_until<=?) ORDER BY local_day,task_key LIMIT 1${lock})
    AND status IN ('pending','leased') AND available_at<=? AND expires_at>? AND attempts<? AND (lease_until IS NULL OR lease_until<=?)
    RETURNING local_day AS day,task_key AS key,lease_token AS token,lease_until AS "leaseUntil",attempts`,crypto.randomUUID(),leaseUntil,now,now,maxAttempts,now,now,now,maxAttempts,now);
  },
  commit,
  async retry(job,available,warning,now){
   const r=await db.query(sql("UPDATE workspace_event_discovery_jobs SET status='pending',available_at=?,lease_token=NULL,lease_until=NULL,last_error=? WHERE "+live,available,checkWarning(warning),...args(job,now)));return r.changes===1;
  },
  async dead(job,warning,now){
   const r=await db.query(sql("UPDATE workspace_event_discovery_jobs SET status='dead',finished_at=?,lease_token=NULL,lease_until=NULL,last_error=? WHERE "+live,now,checkWarning(warning),...args(job,now)));return r.changes===1;
  },
  async health(){return (await one<{pending:number;dead:number}>(db,"SELECT COALESCE(SUM(CASE WHEN status IN ('pending','leased') THEN 1 ELSE 0 END),0) AS pending,COALESCE(SUM(CASE WHEN status='dead' THEN 1 ELSE 0 END),0) AS dead FROM workspace_event_discovery_jobs"))??{pending:0,dead:0};},
 };
}
