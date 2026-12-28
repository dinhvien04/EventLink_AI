import { one,sql,WorkspaceError } from "../db/client.ts";
import type { WorkspaceDb,Statement } from "../db/client.ts";
import { authoritative,evidenceInput,fresh,statusEvidenceMatches,ticketStatus } from "../db/catalog.ts";
import type { CatalogStatus } from "../db/catalog.ts";
import { reserveQuota,cleanExpiredWorkspace } from "../db/session.ts";
import { afterMs,array,instant,json,nowIso,obj } from "../db/validation.ts";

export interface WatchVerificationRequest {eventId:string;offerId:string|null;officialUrl:string|null}
export type WatchVerifier=(request:WatchVerificationRequest,signal:AbortSignal)=>Promise<unknown>;
type Target={id:string;event_id:string;offer_key:string;status:CatalogStatus;last_known_status:CatalogStatus|null;
 checked_at:string|null;release_at:string|null;release_evidence_json:string|null;failures:number;lease_token:string};
const HOUR=3600000,MAX_CHECKS_PER_DAY=32,MAX_BATCH=4;
function checkedObservation(raw:unknown,now:string,target:Target,soleOfferId:string|null){
 const x=obj(raw,"verification response");
 let status=ticketStatus(x.status);
 const checkedAt=instant(x.checkedAt,"checkedAt");
 if(!checkedAt||!fresh(checkedAt,now,2*60*1000)) throw new Error("stale verification");
 const evidence=array(x.evidence??[],"verification evidence",12).map(evidenceInput);
 const matchingOffer=target.offer_key?x.offerId===target.offer_key:(x.offerId==null||x.offerId===soleOfferId);
 const trusted=matchingOffer&&evidence.some(e=>authoritative(e.sourceType)&&statusEvidenceMatches(status,e.claim)&&fresh(e.retrievedAt,now,2*60*1000));
 if(!trusted)status="UNKNOWN";
 // Only accept an announced time from a verified adapter's explicit structured field.
 const releaseAt=trusted?instant(x.releaseAt,"releaseAt"):null;
 return {status,checkedAt,evidence,releaseAt};
}
async function claim(db:WorkspaceDb,now:string):Promise<Target|null>{
 const lease=crypto.randomUUID();
 return one<Target>(db,`UPDATE workspace_watch_targets SET lease_token=?,lease_until=? WHERE id=(
   SELECT t.id FROM workspace_watch_targets t JOIN workspace_events e ON e.id=t.event_id
   WHERE t.next_check_at<=? AND (t.lease_until IS NULL OR t.lease_until<=?)
   AND (e.ends_at IS NULL OR e.ends_at>?)
   AND (e.starts_at IS NULL OR e.starts_at>?)
   AND EXISTS(SELECT 1 FROM workspace_watches w JOIN workspace_sessions s ON s.id=w.owner_id
     WHERE w.target_id=t.id AND w.enabled=1 AND s.expires_at>?)
   ORDER BY t.next_check_at,t.id LIMIT 1 ${db.dialect==="postgres"?"FOR UPDATE OF t SKIP LOCKED":""}
 ) AND next_check_at<=? AND (lease_until IS NULL OR lease_until<=?) RETURNING id,event_id,offer_key,status,last_known_status,checked_at,release_at,release_evidence_json,failures,lease_token`,
 lease,afterMs(now,5*60*1000),now,now,now,afterMs(now,-86400000),now,now,now);
}
function change(t:Target,kind:string,oldValue:string|null,newValue:string,at:string,evidence:unknown,leaseNow:string,changeId=crypto.randomUUID()):Statement{
 return sql(`INSERT INTO workspace_watch_changes(id,target_id,kind,old_value,new_value,observed_at,evidence_json)
 SELECT ?,id,?,?,?,?,? FROM workspace_watch_targets WHERE id=? AND lease_token=? AND lease_until>? ON CONFLICT(id) DO NOTHING`,
 changeId,kind,oldValue,newValue,at,json(evidence),t.id,t.lease_token,leaseNow);
}
async function save(db:WorkspaceDb,t:Target,o:ReturnType<typeof checkedObservation>,now:string){
 const evidence=o.evidence,known=o.status!=="UNKNOWN";
 const releaseAt=o.releaseAt??t.release_at;
 const history:Statement[]=[];
 if(known&&t.last_known_status&&t.last_known_status!==o.status)
   history.push(change(t,"STATUS_CHANGED",t.last_known_status,o.status,o.checkedAt,evidence,now));
 if(o.releaseAt&&t.checked_at&&o.releaseAt!==t.release_at)
   history.push(change(t,"RELEASE_CHANGED",t.release_at,o.releaseAt,o.checkedAt,evidence,now));
 // An announced release is a reminder, not proof of inventory or an actual sale opening.
 const announcedEvidence=o.releaseAt?evidence:(t.release_evidence_json?JSON.parse(t.release_evidence_json) as unknown:[]);
 // Prior explicitly sourced announcement can support a scheduled-time reminder
 // after a successful recheck, even if B no longer publishes a future timestamp.
 if(releaseAt&&known&&Date.parse(releaseAt)<=Date.parse(now)&&
    Date.parse(now)-Date.parse(releaseAt)<=6*HOUR&&Array.isArray(announcedEvidence)&&announcedEvidence.length)
   history.push(change(t,"RELEASE_DUE",null,releaseAt,o.checkedAt,announcedEvidence,now,`${t.id}:due:${releaseAt}`));
 const nearRelease=releaseAt!==null&&Math.abs(Date.parse(releaseAt)-Date.parse(now))<=12*HOUR;
 let delay=known?(o.status==="CLOSED_OR_ENDED"?24*HOUR:nearRelease?2*HOUR:6*HOUR):12*HOUR;
 if(known&&releaseAt&&o.status==="UPCOMING_RELEASE"){const until=Date.parse(releaseAt)-Date.parse(now);if(until>0)delay=Math.min(delay,Math.max(30*60*1000,until));}
 const results=await db.batch([...history,sql(`UPDATE workspace_watch_targets SET status=?,last_known_status=COALESCE(?,last_known_status),
 checked_at=?,last_attempt_at=?,next_check_at=?,release_at=?,release_evidence_json=COALESCE(?,release_evidence_json),observation_json=?,last_error=?,failures=0,lease_token=NULL,lease_until=NULL
 WHERE id=? AND lease_token=? AND lease_until>?`,o.status,known?o.status:null,o.checkedAt,now,afterMs(now,delay),releaseAt,o.releaseAt?json(evidence):null,json(o),known?null:"Verification did not establish current ticket status.",t.id,t.lease_token,now)]);
 return results.at(-1)?.changes===1;
}
async function postpone(db:WorkspaceDb,t:Target,now:string,reason:string,quota=false){
 const count=t.failures+1;
 const delay=quota?6*HOUR:Math.min(24*HOUR,Math.pow(2,Math.min(count,5))*HOUR);
 await db.query(sql(`UPDATE workspace_watch_targets SET status=CASE WHEN ?=1 THEN status ELSE 'UNKNOWN' END,last_attempt_at=?,
 next_check_at=?,last_error=?,failures=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?`,
 Number(quota),now,afterMs(now,delay),reason,quota?t.failures:count,t.id,t.lease_token));
}
async function timedVerify(verify:WatchVerifier,request:WatchVerificationRequest,timeoutMs:number):Promise<unknown>{
 const controller=new AbortController();
 let handle:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([verify(request,controller.signal),new Promise<never>((_,reject)=>{
   handle=setTimeout(()=>{controller.abort();reject(new Error("Verification timed out"));},timeoutMs);
 })]);}finally{if(handle!==undefined)clearTimeout(handle);}
}
/**
 * Lead invokes from a scheduled Worker or an authenticated cron endpoint.
 * Shared target lease prevents overlapping workers from issuing the same check.
 * Each reserved check must ALSO pass B's provider-level quota and timeout.
 * No SMS/email/push calls; successful checks only create source-linked inbox rows.
 */
export async function runWatchScheduler(db:WorkspaceDb,verify:WatchVerifier,opts:{now?:()=>string;maxChecks?:number;dailyLimit?:number;timeoutMs?:number;maintenance?:boolean}={}){
 const clock=opts.now??nowIso;
 const limit=Math.max(0,Math.min(MAX_BATCH,Math.floor(opts.maxChecks??MAX_BATCH)));
 const dailyLimit=Math.max(0,Math.min(MAX_CHECKS_PER_DAY,Math.floor(opts.dailyLimit??MAX_CHECKS_PER_DAY)));
 const timeout=Math.max(250,Math.min(15_000,Math.floor(opts.timeoutMs??8_000)));
 const report={claimed:0,checked:0,failed:0,deferred:0,quotaExhausted:false,notificationChannel:"in_app_only" as const};
 if(opts.maintenance)await cleanExpiredWorkspace(db,clock());
 if(!Number.isFinite(limit)||!Number.isFinite(dailyLimit)||!Number.isFinite(timeout)||dailyLimit===0)return report;
 for(let i=0;i<limit;i++){
  const now=clock(),target=await claim(db,now);if(!target)break;report.claimed++;
  if(!await reserveQuota(db,"watch-checks",dailyLimit,now)){
   await postpone(db,target,now,"Daily monitoring budget exhausted.",true);report.deferred++;report.quotaExhausted=true;break;
  }
  try{
   const event=await one<{official_url:string|null;sole_offer_id:string|null}>(db,`SELECT e.official_url,
      (SELECT CASE WHEN COUNT(*)=1 THEN MIN(o.id) END FROM workspace_offers o WHERE o.event_id=e.id) AS sole_offer_id
      FROM workspace_events e WHERE e.id=?`,target.event_id);
   const raw=await timedVerify(verify,{eventId:target.event_id,offerId:target.offer_key||null,officialUrl:event?.official_url??null},timeout);
   const completed=clock();
   const observation=checkedObservation(raw,completed,target,event?.sole_offer_id??null);
   if(await save(db,target,observation,completed))report.checked++;else report.deferred++;
  }catch(error){
   if(error instanceof WorkspaceError&&["QUOTA_EXCEEDED","RATE_LIMITED"].includes(error.code)){
    await postpone(db,target,clock(),"Shared retrieval budget exhausted.",true);report.deferred++;report.quotaExhausted=true;break;
   }
   // Never replace evidence with invented results, or turn downtime into "sold out".
   await postpone(db,target,clock(),"Ticket verification failed or timed out.");report.failed++;
  }
 }
 return report;
}
