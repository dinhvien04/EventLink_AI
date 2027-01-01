import { createHash,timingSafeEqual } from "node:crypto";
import { getWorkspaceDb,WorkspaceError,type WorkspaceDb } from "../db/client.ts";
import { failure,success } from "../db/session.ts";
import { nowIso } from "../db/validation.ts";
import { noticeRetryDelay } from "../notifications/queue.ts";
import { discoveryPlan,vietnamSchedule } from "./plan.ts";
import { emptyMetrics, type DiscoveryMetrics, type AutoDiscoveryStore,type DiscoveryLease } from "./port.ts";
import { createDiscoveryStore } from "../db/discovery/store.ts";
import { createAutoRetriever,type AutoRetriever } from "./retrieve.ts";

export const DISCOVERY_MAX_ATTEMPTS=4;
const LEASE_MS=120_000,MAX_PER_INVOCATION=9,INVOCATION_MS=49_000;
const iso=(ms:number)=>new Date(ms).toISOString();
const hash=(v:string)=>createHash("sha256").update(v).digest();
const retryWarning=(e:unknown)=>e instanceof WorkspaceError&&/^[A-Z][A-Z0-9_]{1,79}$/.test(e.code)?e.code:"AUTO_DISCOVERY_RETRY";
export async function runAutoDiscovery(store:AutoDiscoveryStore,retriever:AutoRetriever,clock=nowIso,signal?:AbortSignal){
  if(!retriever.ready())throw new WorkspaceError("DISCOVERY_PERMISSION_MISSING","Scheduled discovery permission unavailable.",503);
  const begun=clock(),schedule=vietnamSchedule(begun),deadline=Date.now()+INVOCATION_MS;
  const report={metrics:emptyMetrics(),seeded:0,claimed:0,observationsProcessed:0,complete:0,partial:0,retry:0,dead:0,fenced:0,warnings:[] as string[]};
  if(schedule.due&&!signal?.aborted)report.seeded=await store.seedDay(schedule.day,discoveryPlan(schedule.day),begun);
  async function fail(job:DiscoveryLease,warning:string,expiresAt:string,retryAfterMs=0){
    const at=clock(),next=iso(Date.parse(at)+Math.max(noticeRetryDelay(job.attempts),Number.isFinite(retryAfterMs)?Math.min(86_400_000,Math.max(0,retryAfterMs)):0));
    report.warnings.push(warning);
    // Monthly cap is terminal for today's plan. Tomorrow/month rollover
    // receives its own independently bounded jobs; no hot-loop or refunds.
    const terminal=["AUTO_DISCOVERY_QUOTA_EXCEEDED","PROVIDER_PERMISSION_MISSING","DISCOVERY_PERMISSION_MISSING","SOURCE_COLLECTION_PERMISSION_MISSING"].includes(warning)||job.attempts>=DISCOVERY_MAX_ATTEMPTS||next>=expiresAt;
    const ok=terminal?await store.dead(job,warning,at):await store.retry(job,next,warning,at);
    if(!ok)report.fenced++;else if(terminal)report.dead++;else report.retry++;
  }
  let slots=0;
  async function worker(){
  while(!signal?.aborted&&slots<MAX_PER_INVOCATION&&Date.now()+16_000<deadline){
    slots++;
    const at=clock(),job=await store.claimDue(at,iso(Date.parse(at)+LEASE_MS),DISCOVERY_MAX_ATTEMPTS);
    if(!job)break;
    report.claimed++;
    let task;
    try{task=discoveryPlan(job.day).find(t=>t.key===job.key);}catch{/* invalid persisted job */}
    if(!task||task.expiresAt<=at||Date.parse(at)<Date.parse(task.expiresAt)-2*86_400_000||job.leaseUntil<=at||!Number.isSafeInteger(job.attempts)||job.attempts<1||job.attempts>DISCOVERY_MAX_ATTEMPTS){
      if(await store.dead(job,"INVALID_OR_EXPIRED_DISCOVERY_JOB",clock()))report.dead++;else report.fenced++;
      continue;
    }
    if(signal?.aborted){await fail(job,"DISCOVERY_STOPPED",task.expiresAt);break;}
    let result;
    try{result=await retriever.retrieve(task);}catch(e){await fail(job,retryWarning(e),task.expiresAt);continue;}
    if(result.metrics)for(const key of Object.keys(report.metrics) as (keyof DiscoveryMetrics)[])report.metrics[key]+=result.metrics[key];
    if(signal?.aborted){await fail(job,"DISCOVERY_STOPPED",task.expiresAt);break;}
    report.warnings.push(...result.warnings.filter(w=>/^[A-Z][A-Z0-9_]{1,79}$/.test(w)));
    if(result.partial&&!result.observations.length){await fail(job,"DISCOVERY_PARTIAL_RETRY",task.expiresAt,result.retryAfterMs);continue;}
    const now=clock();
    if(now>=task.expiresAt||now>=job.leaseUntil){report.fenced++;continue;}
    if(result.observations.some(o=>o.permissions.some(p=>p.expiresAt<=now))){
      await fail(job,"SOURCE_COLLECTION_PERMISSION_MISSING",task.expiresAt);continue;
    }
    try{
      if(await store.commit(job,result,now)){
        report.observationsProcessed+=result.observations.length;
        if(result.partial)report.partial++;else report.complete++;
      }else report.fenced++;
    }catch(e){
      // Atomic commit may have succeeded but acknowledgement been lost.
      // The store's fenced retry then returns false; never duplicate a job.
      await fail(job,retryWarning(e),task.expiresAt);
    }
  }
  }
  await Promise.all(Array.from({length:3},()=>worker()));
  if(signal?.aborted)report.warnings.push("DISCOVERY_STOPPED");
  const health=await store.health?.();
  if(health?.dead)report.warnings.push("DISCOVERY_DEAD_LETTER");
  const accepted=report.metrics.extracted-report.metrics.rejected;
  const duplicateRate=accepted>0?report.metrics.duplicates/accepted:null;
  return {...report,health,duplicateRate,warnings:[...new Set(report.warnings)].slice(0,30)};
}
export function createAutoDiscoveryCron(deps:{db?:()=>WorkspaceDb;env?:()=>Record<string,string|undefined>;
  store?:(db:WorkspaceDb)=>AutoDiscoveryStore|null;retriever?:(db:WorkspaceDb,env:Record<string,string|undefined>,clock:()=>string)=>AutoRetriever;
  clock?:()=>string}={}){
  return async(req:Request)=>{
    try{
      const env=(deps.env??(()=>process.env))(),secret=env.CRON_SECRET;
      if(env.EVENTLINK_VN_DISCOVERY_ENABLED!=="1"||!secret||secret.length<32||secret.length>512)
        throw new WorkspaceError("SERVICE_UNAVAILABLE","Automatic discovery is not enabled.",503);
      if(req.method!=="GET"||new URL(req.url).search)throw new WorkspaceError("METHOD_NOT_ALLOWED","GET is required.",405);
      const bearer=req.headers.get("authorization");
      if(!bearer||bearer.length>1024||!timingSafeEqual(hash(bearer),hash("Bearer "+secret)))
        throw new WorkspaceError("UNAUTHORIZED","Invalid cron authorization.",401);
      const clock=deps.clock??nowIso;
      if(env.EVENTLINK_DISCOVERY_DRY_RUN==="1"){
        const {day,due}=vietnamSchedule(clock());
        return success({dryRun:true,day,due,plan:discoveryPlan(day).map(t=>t.key),writes:0,requests:0});
      }
      const db=(deps.db??getWorkspaceDb)(),store=(deps.store??((db:WorkspaceDb)=>createDiscoveryStore(db,env,{reviewOnly:true})))(db);
      if(!store)throw new WorkspaceError("SERVICE_UNAVAILABLE","Durable discovery storage is not configured.",503);
      const retriever=(deps.retriever??createAutoRetriever)(db,env,clock);
      const report=await runAutoDiscovery(store,retriever,clock,req.signal);
      console.info("EVENTLINK_AUTO_DISCOVERY",JSON.stringify(report));
      return success(report);
    }catch(e){return failure(e);}
  };
}
