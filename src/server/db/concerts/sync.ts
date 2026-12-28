import type { Event, Evidence, TicketStatus } from "../../../contracts/eventlink.ts";
import { concertBatchBudget, type ConcertObservation } from "../../concerts/collector.ts";
import type { CollectionAuthorization } from "../../concerts/collection-permission.ts";
import { canonicalUrl } from "../../search/url.ts";
import { configuredTrust, trusted } from "../../events/extraction.ts";
import { authoritative, evidenceInput, fresh, catalogEventStatements, reserveCatalogIngest, statusEvidenceMatches } from "../catalog.ts";
import { one, sql, WorkspaceError, type WorkspaceDb, type Statement } from "../client.ts";
import { reserveQuota } from "../session.ts";
import { afterMs, instant, json, moneyToMinor, nowIso } from "../validation.ts";
import { verifiedSaleStart } from "./sale-evidence.ts";
import { drainConcertNoticeQueue, noticeQueueHealth, NOTICE_BACKLOG_WARN_MS, type NoticeQueueHealth } from "../../notifications/queue.ts";
import { getSmartNotificationStore } from "../../notifications/port.ts";
import { noticeSourceEnabled, invalidateNoticeContinuity, prepareAtomicConcertNotice, type PersistedNoticeOffer } from "../../notifications/committed.ts";

/** Interface assigned to Agent B; collection never receives model/client URLs. */
export type ConcertSource={id:string;url:string;kind:"listing"|"event"};
export type CollectedConcert=ConcertObservation;
export type CollectorBatch={sourceId:string;items:CollectedConcert[];warnings:string[];complete:boolean};
export type Collector=(source:ConcertSource,options:{now:string;maxPages:number;deadlineMs:number;signal:AbortSignal;allowedUrls?:readonly string[]})=>Promise<CollectorBatch>;
type Claimed=ConcertSource & {lease_token:string;failures:number};
const MAX_PAGES=6,MAX_ITEMS=12,LEASE_MS=5*60_000,DELAY_MS=6*3600_000;
const sourceApproved=(url:string)=>canonicalUrl(url)===url&&url.startsWith("https://")&&trusted(configuredTrust().sourceType(url));

async function claim(db:WorkspaceDb,now:string):Promise<Claimed|null>{
 const token=crypto.randomUUID();
 const claimed=await one<Claimed>(db,`UPDATE workspace_concert_sources SET lease_token=?,lease_until=? WHERE id=(
 SELECT id FROM workspace_concert_sources WHERE enabled=1 AND next_sync_at<=? AND (lease_until IS NULL OR lease_until<=?)
 ORDER BY next_sync_at,id LIMIT 1 ${db.dialect==="postgres"?"FOR UPDATE SKIP LOCKED":""}
 ) AND enabled=1 AND next_sync_at<=? AND (lease_until IS NULL OR lease_until<=?)
 RETURNING id,url,kind,lease_token,failures`,token,afterMs(now,LEASE_MS),now,now,now,now);
 return claimed;
}
function liveLease(source:Claimed,now:string):[string,string,string]{return [source.id,source.lease_token,now];}
const checkLease="EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND lease_token=? AND lease_until>? AND enabled=1)";
function safeEvidence(event:Event,observedAt:string):Evidence[]{
 return event.evidence.filter(e=>authoritative(e.sourceType)&&sourceApproved(e.url)&&fresh(e.retrievedAt,observedAt,120_000)).slice(0,40).map(evidenceInput);
}
function normalizeName(name:unknown):string|null{
 return typeof name==="string"&&name.trim().length>0&&name.length<=120&&!/[\u0000-\u001f\u007f]/u.test(name)?name.trim():null;
}
/** Idempotent observation rows; never infer sale, artist, inventory or price from AI guesses.
 * Catalog ingest itself validates the normalized event, evidence and offer references.
 */
async function persistCollected(db:WorkspaceDb,source:Claimed,item:CollectedConcert,now:string,notice:boolean,complete:boolean){
 const at=instant(item.observedAt,"observedAt");
 if(!at||!fresh(at,now,120_000)||item.event.category!=="concert"||!/^event_[a-f0-9]{24}$/.test(item.event.id))throw new Error("invalid concert observation");
 const evidence=safeEvidence(item.event,at);
 const primary=canonicalUrl(item.event.officialUrl);
 if(!primary||!evidence.some(e=>e.url===primary))throw new Error("unreviewed event");
 if(!await one(db,"SELECT id FROM workspace_concert_sources WHERE id=? AND lease_token=? AND lease_until>? AND enabled=1",...liveLease(source,now)))throw new Error("expired lease");
 // Verify every current reviewed sale claim before bounding the stored proof.
 // Malformed or contradictory optional metadata never discards the event.
 const sale=verifiedSaleStart(item.onSaleAt,evidence,at);
 const proofIds=new Set(sale?.proof.map(e=>e.id)??[]);
 const rejectedSaleIds=new Set(item.event.evidence.filter(e=>e.claim.trim()==="ticket_sale_start"&&!proofIds.has(e.id)).map(e=>e.id));
 const rejectedSale=!sale&&(item.onSaleAt!==null||rejectedSaleIds.size>0);
 const retained=item.event.evidence.filter(e=>!rejectedSaleIds.has(e.id))
  .map(e=>authoritative(e.sourceType)&&!sourceApproved(e.url)?{...e,sourceType:"unknown" as const}:e);
 const retainedIds=new Set(retained.map(e=>e.id));
 const normalized:Event={...item.event,evidence:retained,
  offers:item.event.offers.map(o=>({...o,evidenceIds:o.evidenceIds.filter(id=>!rejectedSaleIds.has(id)),
   bookingUrl:o.bookingUrl&&sourceApproved(o.bookingUrl)?o.bookingUrl:null}))
 };
 const catalog=catalogEventStatements(normalized,now);
 const names=evidence.some(e=>e.claim==="artist_names")&&Array.isArray(item.artistNames)?[...new Set(item.artistNames.map(normalizeName).filter((n):n is string=>n!==null))].slice(0,20):[];
 const saleAt=sale?.at??null;
 const metadataEvidence=[...(sale?.proof??[]),...evidence.filter(e=>e.claim==="artist_names")].slice(0,12);
 const stmts:Statement[]=[sql(`INSERT INTO workspace_concert_meta(event_id,source_id,artist_names_json,on_sale_at,evidence_json,last_synced_at)
 SELECT ?,?,?,?,?,? WHERE ${checkLease}
 ON CONFLICT(event_id) DO UPDATE SET source_id=excluded.source_id,artist_names_json=excluded.artist_names_json,on_sale_at=excluded.on_sale_at,evidence_json=excluded.evidence_json,last_synced_at=excluded.last_synced_at
 WHERE workspace_concert_meta.last_synced_at<=excluded.last_synced_at`,
 item.event.id,source.id,json(names),saleAt,json(metadataEvidence),at,...liveLease(source,now))];
 const proofs:PersistedNoticeOffer[]=[];
 for(const offer of item.event.offers.slice(0,20)){
  if(!/^offer_[a-f0-9]{24}$/.test(offer.id)||!fresh(offer.checkedAt,at,120_000))continue;
  const related=evidence.filter(e=>retainedIds.has(e.id)&&offer.evidenceIds.includes(e.id)).slice(0,12);
  const status:TicketStatus=related.some(e=>statusEvidenceMatches(offer.status,e.claim))?offer.status:"UNKNOWN";
  const price=related.some(e=>["ticket_offer","free_admission"].includes(e.claim))&&offer.currency!==null;
  if(!related.length)continue;
  const priceMin=price?moneyToMinor(offer.priceMin,offer.currency!,"price"):null,priceMax=price?moneyToMinor(offer.priceMax,offer.currency!,"price"):null;
  proofs.push({offerId:offer.id,status,priceMin,priceMax,currency:price?offer.currency:null,evidence:related});
  stmts.push(sql(`INSERT INTO workspace_concert_observations(source_id,event_id,offer_id,observed_at,price_min,price_max,currency,status,evidence_json)
  SELECT ?,?,?,?,?,?,?,?,? WHERE ${checkLease}
  ON CONFLICT(source_id,event_id,offer_id,observed_at) DO NOTHING`,
  source.id,item.event.id,offer.id,at,price?moneyToMinor(offer.priceMin,offer.currency!,"price"):null,
  price?moneyToMinor(offer.priceMax,offer.currency!,"price"):null,price?offer.currency:null,status,json(related),...liveLease(source,now)));
 }
 const existing=notice?await one<{updated_at:string}>(db,"SELECT updated_at FROM workspace_events WHERE id=?",item.event.id):null;
 const plan=notice?await prepareAtomicConcertNotice(db,{source,item,complete:complete&&!rejectedSale,knownAt:existing?.updated_at??null,leaseToken:source.lease_token,now,normalized,names,saleAt,offers:proofs}):null;
 await reserveCatalogIngest(db,now);
 await db.batch([...(plan?.before??[]),...catalog,...stmts,...(plan?.after??[])]);
 return {rejectedSale,noticeIncomplete:plan?.incomplete??false};
}
const safeWarning=(w:unknown)=>typeof w==="string"&&/^[A-Z][A-Z0-9_]{1,79}$/.test(w)?w:"COLLECTION_WARNING";
async function finish(db:WorkspaceDb,source:Claimed,runId:string,now:string,status:"success"|"partial"|"failed",saved:number,warnings:string[]){
 const delay=status==="success"?DELAY_MS:Math.min(24*3600000,2**Math.min(source.failures+1,5)*3600000);
 await db.batch([
 sql(`UPDATE workspace_concert_runs SET completed_at=?,status=?,events_saved=?,warnings_json=? WHERE id=? AND status='running' AND ${checkLease}`,
 now,status,saved,json([...new Set(warnings)].slice(0,20)),runId,...liveLease(source,now)),
 sql(`UPDATE workspace_concert_sources SET next_sync_at=?,last_success_at=CASE WHEN ?='success' THEN ? ELSE last_success_at END,failures=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=? AND lease_until>?`,
 afterMs(now,delay),status,now,status==="success"?0:source.failures+1,...liveLease(source,now))
 ]);
}
/** One bounded, independently leased source per invocation; no public entrypoint. */
export async function runConcertSync(db:WorkspaceDb,collector:Collector,opts:{now?:()=>string;approved?:(url:string)=>boolean;deadlineMs?:number;authorizeCollection?:CollectionAuthorization}={}){
 const clock=opts.now??nowIso,started=clock(),source=await claim(db,started),warnings:string[]=[];
 // Drain on idle invocations too; no source fetch or quota reservation for retry.
 // A failed dispatch is independent of the already-committed observation.
 let noticeQueue:NoticeQueueHealth|undefined;
 const drain=async()=>{
  if(process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED!=="1")return;
  const store=getSmartNotificationStore(db);
  if(!store)return;
  try{
   const work=await drainConcertNoticeQueue(db,store,clock,undefined,opts.authorizeCollection);
   if(work.retry)warnings.push("SMART_NOTIFICATION_RETRY_PENDING");
   if(work.dead)warnings.push("SMART_NOTIFICATION_RETRY_DEAD");
  }catch{warnings.push("SMART_NOTIFICATION_RETRY_PENDING");}
  try{
   noticeQueue=await noticeQueueHealth(db,clock(),opts.authorizeCollection);
   if(noticeQueue.dead)warnings.push("SMART_NOTIFICATION_RETRY_DEAD");
   if(noticeQueue.blocked)warnings.push("SMART_NOTIFICATION_SOURCE_BLOCKED");
   if(noticeQueue.dueLagMs>=NOTICE_BACKLOG_WARN_MS||noticeQueue.expiredUnfinalized)warnings.push("SMART_NOTIFICATION_BACKLOG");
  }catch{warnings.push("SMART_NOTIFICATION_MONITOR_UNAVAILABLE");}
 };
 if(!source){await drain();return {claimed:0,saved:0,status:"idle" as const,warnings:[...new Set(warnings)],...(noticeQueue?{noticeQueue}:{})};}
 const runId=crypto.randomUUID();
 let saved=0,status:"success"|"partial"|"failed"="failed";
 let attemptedSingletonAt:string|undefined;
 await db.batch([
 sql("UPDATE workspace_concert_runs SET status='failed',completed_at=?,warnings_json=? WHERE source_id=? AND status='running'",started,json(["ABANDONED_RUN"]),source.id),
 sql("INSERT INTO workspace_concert_runs(id,source_id,started_at,status) VALUES(?,?,?,'running')",runId,source.id,started)
 ]);
 try{
  if(!(opts.approved??sourceApproved)(source.url))throw new WorkspaceError("SOURCE_NOT_REVIEWED","Source has not been reviewed.",403);
  const permission=opts.authorizeCollection?.(source,started);
  if(opts.authorizeCollection&&!permission)throw new WorkspaceError("SOURCE_COLLECTION_PERMISSION_MISSING","Source has no current collection permission.",403);
  const deadlineMs=Math.max(500,Math.min(opts.deadlineMs??18000,20000));
  const permissionFits=()=>!permission||Date.parse(permission.expiresAt)-Date.parse(clock())>deadlineMs;
  if(!permissionFits())throw new WorkspaceError("SOURCE_COLLECTION_PERMISSION_MISSING","Source collection permission expires before the batch deadline.",403);
  const budget=concertBatchBudget({maxPages:MAX_PAGES,deadlineMs});
  if(!await reserveQuota(db,"retrieval:source-operations",80,started,budget.maxHttpReads))throw new WorkspaceError("QUOTA_EXCEEDED","Shared source budget exhausted.",429);
  // Quota storage itself may consume time. Do not start a provider read if
  // the current grant does not cover the entire bounded collection window.
  if(!permissionFits())throw new WorkspaceError("SOURCE_COLLECTION_PERMISSION_MISSING","Source collection permission expires before the batch deadline.",403);
  const signal=AbortSignal.timeout(deadlineMs);
  let cancel:(()=>void)|undefined;
  let batch:CollectorBatch;
  try{
   batch=await Promise.race([collector({id:source.id,url:source.url,kind:source.kind},{now:started,maxPages:MAX_PAGES,deadlineMs,signal,...(permission?{allowedUrls:[permission.sourceUrl,...permission.detailUrls]}:{})}),new Promise<never>((_,reject)=>{cancel=()=>reject(new Error("collection deadline"));signal.addEventListener("abort",cancel,{once:true});})]);
  }finally{if(cancel)signal.removeEventListener("abort",cancel);}
  if(opts.authorizeCollection&&!opts.authorizeCollection(source,clock()))throw new WorkspaceError("SOURCE_COLLECTION_PERMISSION_MISSING","Source collection permission expired.",403);
  if(batch.sourceId!==source.id||!Array.isArray(batch.items)||!Array.isArray(batch.warnings))throw new Error("invalid collector response");
  warnings.push(...batch.warnings.slice(0,20).map(safeWarning));
  const notices=noticeSourceEnabled(db,source);
  const singleton=batch.complete&&batch.items.length===1;
  // Persist a gap before writing any incomplete/multi-item batch. A process
  // interruption after catalog writes must not resurrect an old baseline.
  if(notices&&!singleton)await invalidateNoticeContinuity(db,source,source.lease_token,clock());
  const seen=new Set<string>();
  for(const item of batch.items.slice(0,MAX_ITEMS)){
   if(seen.has(item.event.id))continue;
   seen.add(item.event.id);
   try{
    if(opts.authorizeCollection&&!opts.authorizeCollection(source,clock())){warnings.push("SOURCE_COLLECTION_PERMISSION_MISSING");break;}
    if(notices&&singleton&&typeof item.observedAt==="string"&&Number.isFinite(Date.parse(item.observedAt)))attemptedSingletonAt=item.observedAt;
    const result=await persistCollected(db,source,item,clock(),notices&&singleton,singleton);
    if(result.rejectedSale)warnings.push("SALE_EVIDENCE_INCOMPLETE");
    if(result.noticeIncomplete)warnings.push("SMART_NOTIFICATION_INCOMPLETE");
    saved++;
   }
   catch{warnings.push("CATALOG_PERSISTENCE_INCOMPLETE");}
  }
  status=batch.complete&&batch.items.length<=MAX_ITEMS&&!warnings.includes("CATALOG_PERSISTENCE_INCOMPLETE")&&!warnings.includes("SALE_EVIDENCE_INCOMPLETE")&&!warnings.includes("SMART_NOTIFICATION_INCOMPLETE")&&!warnings.includes("SOURCE_COLLECTION_PERMISSION_MISSING")?"success":saved?"partial":"failed";
 }catch(error){warnings.push(error instanceof WorkspaceError?safeWarning(error.code):"COLLECTION_FAILED");}
 // An incomplete source never supplies a continuous prior observation.
 if(status!=="success"&&noticeSourceEnabled(db,source)){
  try{await invalidateNoticeContinuity(db,source,source.lease_token,clock(),attemptedSingletonAt);}catch{warnings.push("SMART_NOTIFICATION_INCOMPLETE");}
 }
 await finish(db,source,runId,clock(),status,saved,warnings);
 await drain();
 return {claimed:1,saved,status,warnings:[...new Set(warnings)],...(noticeQueue?{noticeQueue}:{})};
}
