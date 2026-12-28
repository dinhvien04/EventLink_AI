import { createHash,timingSafeEqual } from "node:crypto";
import type { EventCategory } from "../../../contracts/eventlink.ts";
import { eventService,type EventService } from "../../events/service.ts";
import { configuredTrust,trusted,normalizeIdentity } from "../../events/extraction.ts";
import { canonicalUrl } from "../../search/url.ts";
import { eventDiscoveryPermissions } from "../../concerts/collection-permission.ts";
import { catalogEventStatements,reserveCatalogIngest,fresh,authoritative } from "../catalog.ts";
import { one,sql,WorkspaceError,getWorkspaceDb,type WorkspaceDb } from "../client.ts";
import { createSequentialSearchQuota } from "../search-quota.ts";
import { reserveQuota,success,failure } from "../session.ts";
import { afterMs,nowIso } from "../validation.ts";

export const DAILY_CATEGORIES=["concert","culture","exhibition","sports","education","community"] as const satisfies readonly EventCategory[];
const localDay=(at:string)=>new Date(Date.parse(at)+7*3600000).toISOString().slice(0,10);
const hash=(value:string)=>createHash("sha256").update(value).digest();
type Job={local_day:string;category:typeof DAILY_CATEGORIES[number];attempts:number;lease_token:string;expires_at:string};
type Service=Pick<EventService,"searchEvents"|"gate"|"usesCreditPriority">;
const MAX_ATTEMPTS=3,LEASE_MS=5*60_000;
const live=()=>"EXISTS(SELECT 1 FROM workspace_event_discovery_jobs WHERE local_day=? AND category=? AND status='leased' AND lease_token=? AND lease_until>? AND expires_at>?)";
async function claim(db:WorkspaceDb,now:string){
 const token=crypto.randomUUID();
 return one<Job>(db,`UPDATE workspace_event_discovery_jobs SET status='leased',attempts=attempts+1,lease_token=?,lease_until=?
 WHERE (local_day,category)=(SELECT local_day,category FROM workspace_event_discovery_jobs WHERE status IN('pending','leased')
 AND available_at<=? AND expires_at>? AND attempts<? AND (lease_until IS NULL OR lease_until<=?)
 ORDER BY local_day,category LIMIT 1 ${db.dialect==="postgres"?"FOR UPDATE SKIP LOCKED":""})
 AND status IN('pending','leased') AND available_at<=? AND expires_at>? AND attempts<? AND (lease_until IS NULL OR lease_until<=?)
 RETURNING local_day,category,attempts,lease_token,expires_at`,token,afterMs(now,LEASE_MS),now,now,MAX_ATTEMPTS,now,now,now,MAX_ATTEMPTS,now);
}
/** Same on-demand provider and catalog repository, dedicated automatic quota,
 * exact source rights before reads/writes. No inferred inventory or identity. */
export async function runDailyEventDiscovery(db:WorkspaceDb,service:Service=eventService,opts:{
 now?:()=>string;env?:Record<string,string|undefined>;maxClaims?:number
}={}){
 const clock=opts.now??nowIso,env=opts.env??process.env,started=clock(),day=localDay(started);
 if(db.dialect!==undefined&&db.dialect!=="postgres"&&db.dialect!=="sqlite")throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Unsupported discovery storage.",503);
 const permissions=()=>eventDiscoveryPermissions(clock(),env.EVENTLINK_EVENT_COLLECTION_PERMISSIONS);
 const canRead=(url:string)=>permissions().some(p=>p.sourceUrl===url&&Date.parse(p.expiresAt)>Date.parse(clock())+15_000)&&trusted(configuredTrust(env).sourceType(url));
 if(!service.usesCreditPriority||!permissions().some(p=>canRead(p.sourceUrl)))return {status:"blocked",claimed:0,saved:0,warnings:["EVENT_COLLECTION_PERMISSION_MISSING"],pending:0,dead:0};
 // Exactly one durable job per local day/category. Bounded expired-lease sweep.
 await db.batch([
  ...DAILY_CATEGORIES.map(category=>sql(`INSERT INTO workspace_event_discovery_jobs(local_day,category,available_at,expires_at)
    VALUES(?,?,?,?) ON CONFLICT(local_day,category) DO NOTHING`,day,category,started,afterMs(started,48*3600000))),
  sql(`UPDATE workspace_event_discovery_jobs SET status='dead',lease_token=NULL,lease_until=NULL,finished_at=?,
   last_error=CASE WHEN expires_at<=? THEN 'EXPIRED' ELSE 'EXHAUSTED' END
   WHERE (local_day,category) IN (SELECT local_day,category FROM workspace_event_discovery_jobs
    WHERE status IN('pending','leased') AND (lease_until IS NULL OR lease_until<=?) AND (expires_at<=? OR attempts>=?)
    ORDER BY local_day,category LIMIT 32)
   AND status IN('pending','leased') AND (lease_until IS NULL OR lease_until<=?) AND (expires_at<=? OR attempts>=?)`,
   started,started,started,started,MAX_ATTEMPTS,started,started,MAX_ATTEMPTS)
 ]);
 const quota=createSequentialSearchQuota(db,service.gate.limits,clock,"automatic");
 const warnings=new Set<string>();let claimed=0,saved=0;
 const deadline=Date.now()+42_000,max=Math.min(9,Math.max(0,opts.maxClaims??9));
 async function worker(){
  for(;;){
   if(claimed>=max||Date.now()+8000>=deadline)return;
   // Reserve local work slot before await; overlapping invocations are fenced by PG lease.
   claimed++;
   const job=await claim(db,clock());
   if(!job){claimed--;return;}
   let count=0,error:string|null=null;
   try{
    if(!permissions().some(p=>canRead(p.sourceUrl))){error="PERMISSION_MISSING";throw Error(error);}
    // Separate shared bound on scheduled source work, in addition to actual provider reservations.
    if(!await reserveQuota(db,"retrieval:source-operations",80,clock()))throw Error("source budget");
    const response=await service.searchEvents({locale:"vi",categories:[job.category],dateFrom:job.local_day,
     dateTo:new Date(Date.parse(job.local_day+"T00:00:00Z")+90*86400000).toISOString().slice(0,10)},quota,
     {canRead,timeoutMs:8000});
    if(response.warnings.some(w=>w==="SEARCH_UNAVAILABLE"||w==="NO_SEARCH_PROVIDER_CONFIGURED"||w==="REQUEST_TIMEOUT"||w==="TAVILY_PRIMARY_NOT_EXHAUSTED"))error="SEARCH_UNAVAILABLE";
    const seen=new Set<string>();
    const urlCounts=new Map<string,Set<string>>();
    for(const event of response.events){const url=canonicalUrl(event.officialUrl);if(url){if(!urlCounts.has(url))urlCounts.set(url,new Set());urlCounts.get(url)!.add(event.id);}}
    for(const event of response.events.slice(0,12)){
     if(seen.has(event.id))continue;seen.add(event.id);
     const url=canonicalUrl(event.officialUrl),at=clock();
     if(url&&(urlCounts.get(url)?.size??0)>1){warnings.add("EVENT_IDENTITY_REVIEW_REQUIRED");continue;}
     if(!url||!canRead(url)||event.category!==job.category||!event.startsAt||
       !/^(vn|viet nam|vietnam)$/.test(normalizeIdentity(event.country??""))||
       !event.evidence.some(e=>e.url===url&&authoritative(e.sourceType)&&e.claim==="event_identity"&&fresh(e.retrievedAt,at,120_000)))continue;
     // Existing concert collector owns its atomic history/snapshot/notice transaction.
     // Never overwrite a registered source through discovery.
     if(await one(db,"SELECT id FROM workspace_concert_sources WHERE url=? LIMIT 1",url))continue;
     // Different occurrence with the same URL is ambiguous without a stable
     // provider identity. Hold rather than silently remap watches/reschedules.
     if(await one(db,"SELECT id FROM workspace_events WHERE official_url=? AND id<>? LIMIT 1",url,event.id)){warnings.add("EVENT_IDENTITY_REVIEW_REQUIRED");continue;}
     const statements=catalogEventStatements(event,at);
     await reserveCatalogIngest(db,at);
     if(!canRead(url))continue;
     // Lock/fence the job in the SAME write batch. A failed fence assertion
     // aborts all catalog writes; the source must still be currently permitted.
     const guard=db.dialect==="postgres"?sql(`SELECT 1/(COUNT(*) * CASE WHEN NOT EXISTS(SELECT 1 FROM workspace_events WHERE official_url=? AND id<>?) AND NOT EXISTS(SELECT 1 FROM workspace_concert_sources WHERE url=?) THEN 1 ELSE 0 END) AS ok FROM (SELECT local_day FROM workspace_event_discovery_jobs
      WHERE local_day=? AND category=? AND status='leased' AND lease_token=? AND lease_until>? AND expires_at>? FOR SHARE) fence`,url,event.id,url,job.local_day,job.category,job.lease_token,at,at):sql(
      `UPDATE workspace_event_discovery_jobs SET saved=CASE WHEN ${live()} THEN saved ELSE NULL END WHERE local_day=? AND category=?`,job.local_day,job.category,job.lease_token,at,at,job.local_day,job.category);
     try{await db.batch([guard,...statements]);count++;}
     catch{error="PERSISTENCE_INCOMPLETE";}
    }
   }catch{error=error??"RETRY";}
   const at=clock(),terminal=job.attempts>=MAX_ATTEMPTS||at>=job.expires_at;
   const status=error?(terminal?"dead":"pending"):"done";
   const ack=await db.query(sql(`UPDATE workspace_event_discovery_jobs SET status=?,lease_token=NULL,lease_until=NULL,finished_at=?,
    available_at=?,saved=?,last_error=? WHERE local_day=? AND category=? AND status='leased' AND lease_token=? AND lease_until>?`,
    status,status==="pending"?null:at,afterMs(at,10*60_000*job.attempts),count,error,job.local_day,job.category,job.lease_token,at));
   if(ack.changes)saved+=count;else warnings.add("DISCOVERY_LEASE_LOST");
   if(error)warnings.add("DISCOVERY_"+error);
  }
 }
 await Promise.all(Array.from({length:3},()=>worker()));
 const health=await one<{pending:number;dead:number}>(db,`SELECT
  COALESCE(SUM(CASE WHEN status IN('pending','leased') THEN 1 ELSE 0 END),0) AS pending,
  COALESCE(SUM(CASE WHEN status='dead' THEN 1 ELSE 0 END),0) AS dead
  FROM workspace_event_discovery_jobs`);
 if(health?.dead)warnings.add("DISCOVERY_DEAD_LETTER");
 return {status:health?.pending||warnings.size?"partial":"complete",claimed,saved,warnings:[...warnings],pending:health?.pending??0,dead:health?.dead??0};
}
export function createDailyDiscoveryHandler(deps:{db?:()=>WorkspaceDb;env?:()=>Record<string,string|undefined>;service?:Service;now?:()=>string}={}){
 return async(req:Request)=>{
  try{
   const env=(deps.env??(()=>process.env))(),secret=env.CRON_SECRET;
   if(env.EVENTLINK_VN_DISCOVERY_ENABLED!=="1"||!secret||secret.length<32||secret.length>512)throw new WorkspaceError("SERVICE_UNAVAILABLE","Daily discovery disabled.",503);
   if(req.method!=="GET"||new URL(req.url).search)throw new WorkspaceError("INVALID_INPUT","GET without query required.",400);
   const authorization=req.headers.get("authorization");
   if(!authorization||authorization.length>1024||!timingSafeEqual(hash(authorization),hash("Bearer "+secret)))throw new WorkspaceError("UNAUTHORIZED","Invalid cron authorization.",401);
   const report=await runDailyEventDiscovery((deps.db??getWorkspaceDb)(),deps.service??eventService,{env,now:deps.now});
   console.info("EVENTLINK_DAILY_DISCOVERY",JSON.stringify(report));return success(report);
  }catch(error){return failure(error);}
 };
}
