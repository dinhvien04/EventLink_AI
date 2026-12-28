import { sql, type Statement, type WorkspaceDb, type SqlValue } from "../db/client.ts";
import { afterMs, nowIso } from "../db/validation.ts";
import { configuredTrust, trusted } from "../events/extraction.ts";
import { canonicalUrl } from "../search/url.ts";
import { occurrencePropertyId } from "../concerts/identity-primitives.ts";
import type { ApprovedOccurrenceContract } from "../concerts/notice-identity.ts";
import type { NotificationCandidate, SmartNotificationStore } from "./port.ts";

export const NOTICE_MAX_ATTEMPTS = 8;
const LEASE_MS = 120_000, MAX_AGE_MS = 24 * 3600_000, MAX_PER_DRAIN = 4;
type Source = {id:string;url:string;kind:"listing"|"event"};
type Job = {candidate_key:string;candidate_json:string;observed_at:string;attempts:number;lease_token:string;expires_at:string};

function approvals(): ApprovedOccurrenceContract[] {
 if(process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED!=="1")return [];
 const raw=process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS??"";
 if(!raw||raw.length>16384)return [];
 try {
  const all:unknown=JSON.parse(raw);
  if(!Array.isArray(all)||all.length>50)return [];
  return all.filter((v):v is ApprovedOccurrenceContract=>!!v&&typeof v==="object"&&
    typeof v.sourceId==="string"&&typeof v.sourceUrl==="string"&&v.sourceUrl.startsWith("https://")&&
    canonicalUrl(v.sourceUrl)===v.sourceUrl&&trusted(configuredTrust().sourceType(v.sourceUrl))&&occurrencePropertyId(v.propertyId)&&
    all.filter(a=>a&&typeof a==="object"&&a.sourceId===v.sourceId&&a.sourceUrl===v.sourceUrl).length===1);
 }catch{return [];}
}
export function approvalFor(source:Source) {
 return source.kind==="event"?approvals().find(a=>a.sourceId===source.id&&a.sourceUrl===source.url):undefined;
}

/** The caller MUST batch every candidate insert with the corresponding fenced
 * snapshot CAS. Match the exact persisted snapshot (including previous proof)
 * so an optimistic conflict cannot enqueue a transition from the wrong baseline.
 * No owner data is ever stored in the queue. */
export function durableCandidateStatements(input:{
 source:Source;propertyId:string;occurrenceKey:string;observedAt:string;currentJson:string;previousJson:string|null;
 sourceLease:string;now:string;candidates:NotificationCandidate[];
}):Statement[] {
 const {source,propertyId,occurrenceKey,observedAt,currentJson,previousJson,sourceLease,now,candidates}=input;
 return candidates.flatMap(candidate=>{
  const expiry=afterMs(observedAt,MAX_AGE_MS);
  // Never deliver an upcoming-sale reminder after sale start (or a "new"
  // concert after start). Other kinds explicitly describe past observations.
  const expiresAt=(candidate.kind==="SALE_UPCOMING"||candidate.kind==="ARTIST_CONCERT_NEW")&&candidate.newValue<expiry
    ?candidate.newValue:expiry;
  if(expiresAt<=now)return [];
  return [sql(`INSERT INTO workspace_concert_notice_queue
   (candidate_key,source_id,source_url,property_id,observed_at,candidate_json,created_at,available_at,expires_at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(
    SELECT 1 FROM workspace_concert_notice_snapshots n JOIN workspace_concert_sources s ON s.id=n.source_id
    WHERE n.source_id=? AND n.occurrence_key=? AND n.observed_at=? AND n.continuous=1
      AND n.current_json=? AND COALESCE(n.previous_json,'')=? AND s.enabled=1 AND s.url=? AND s.kind='event'
      AND s.lease_token=? AND s.lease_until>?)
   ON CONFLICT(candidate_key) DO NOTHING`,candidate.key,source.id,source.url,propertyId,observedAt,JSON.stringify(candidate),now,now,expiresAt,
   source.id,occurrenceKey,observedAt,currentJson,previousJson??"",source.url,sourceLease,now)];
 });
}

/** Dead letters are explicit and inspectable (no payload or private owner data
 * in cron output). Expiry/final attempt sweep is bounded and never steals a
 * live lease. All clocks below are server-owned; not request parameters. */
async function expireJobs(db:WorkspaceDb,now:string) {
 const result=await db.query(sql(`UPDATE workspace_concert_notice_queue SET status='dead',lease_token=NULL,lease_until=NULL,
  last_error=CASE WHEN expires_at<=? THEN 'EXPIRED' ELSE 'RETRY_EXHAUSTED' END,finished_at=?
  WHERE candidate_key IN (SELECT candidate_key FROM workspace_concert_notice_queue
    WHERE status IN('pending','leased') AND (lease_until IS NULL OR lease_until<=?)
      AND (expires_at<=? OR attempts>=?) ORDER BY expires_at,candidate_key LIMIT 32)
  AND status IN('pending','leased') AND (lease_until IS NULL OR lease_until<=?) AND (expires_at<=? OR attempts>=?)`,
  now,now,now,now,NOTICE_MAX_ATTEMPTS,now,now,NOTICE_MAX_ATTEMPTS));
 return result.changes;
}
async function claim(db:WorkspaceDb,now:string):Promise<Job|null> {
 const entries=approvals();
 if(!entries.length)return null;
 const params:SqlValue[]=entries.flatMap(a=>[a.sourceId,a.sourceUrl,a.propertyId]);
 const allowed=entries.map(()=>"(q.source_id=? AND q.source_url=? AND q.property_id=?)").join(" OR ");
 const token=crypto.randomUUID();
 const result=await db.query<Job>(sql(`UPDATE workspace_concert_notice_queue SET status='leased',attempts=attempts+1,lease_token=?,lease_until=?
  WHERE candidate_key=(SELECT q.candidate_key FROM workspace_concert_notice_queue q
   JOIN workspace_concert_sources s ON s.id=q.source_id AND s.enabled=1 AND s.kind='event' AND s.url=q.source_url
   WHERE q.status IN('pending','leased') AND q.available_at<=? AND q.expires_at>? AND q.attempts<?
    AND (q.lease_until IS NULL OR q.lease_until<=?) AND (${allowed})
   ORDER BY q.available_at,q.candidate_key LIMIT 1 ${db.dialect==="postgres"?"FOR UPDATE OF q SKIP LOCKED":""})
  AND status IN('pending','leased') AND available_at<=? AND expires_at>? AND attempts<?
  AND (lease_until IS NULL OR lease_until<=?)
  RETURNING candidate_key,candidate_json,observed_at,attempts,lease_token,expires_at`,
  token,afterMs(now,LEASE_MS),now,now,NOTICE_MAX_ATTEMPTS,now,...params,now,now,NOTICE_MAX_ATTEMPTS,now));
 return result.rows[0]??null;
}

/** Bounded retry with dead-letter state. A stale worker may not acknowledge a
 * replacement's lease. The Neon fanout transaction also checks/locks the fence
 * on EVERY page, and atomically rechecks current owner, consent, expiry, watch
 * or artist and unique owner/candidate key. A crash after insertion and before
 * acknowledgement therefore retries the same candidate without duplication. */
export async function drainConcertNoticeQueue(db:WorkspaceDb,store:Pick<SmartNotificationStore,"enqueueEligible">,
 clock=nowIso,max=MAX_PER_DRAIN) {
 const result={done:0,retry:0,dead:0};
 if(process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED!=="1")return result;
 result.dead=await expireJobs(db,clock());
 const start=Date.now();
 for(let i=0;i<Math.min(MAX_PER_DRAIN,Math.max(0,max))&&Date.now()-start<8000;i++){
  const job=await claim(db,clock());
  if(!job)break;
  try{
   const candidate=JSON.parse(job.candidate_json) as NotificationCandidate;
   if(candidate.key!==job.candidate_key||candidate.observedAt!==job.observed_at)throw new Error("NOTICE_QUEUE_PAYLOAD_INVALID");
   await store.enqueueEligible(candidate,clock(),{token:job.lease_token});
   const at=clock();
   const ack=await db.query(sql(`UPDATE workspace_concert_notice_queue SET status='done',lease_token=NULL,lease_until=NULL,last_error=NULL,finished_at=?
    WHERE candidate_key=? AND status='leased' AND lease_token=? AND lease_until>? AND expires_at>?`,at,job.candidate_key,job.lease_token,at,at));
   result.done+=ack.changes;
   if(!ack.changes)result.retry++;
  }catch{
   const at=clock(),terminal=job.attempts>=NOTICE_MAX_ATTEMPTS||job.expires_at<=at;
   const updated=await db.query(sql(`UPDATE workspace_concert_notice_queue SET status=?,lease_token=NULL,lease_until=NULL,last_error=?,available_at=?,finished_at=?
    WHERE candidate_key=? AND status='leased' AND lease_token=? AND lease_until>?`,terminal?"dead":"pending",
    terminal?(job.expires_at<=at?"EXPIRED":"RETRY_EXHAUSTED"):"FANOUT_RETRY",afterMs(at,Math.min(3600_000,60_000*2**(job.attempts-1))),
    terminal?at:null,job.candidate_key,job.lease_token,at));
   if(terminal&&updated.changes)result.dead++;else result.retry++;
  }
 }
 return result;
}
