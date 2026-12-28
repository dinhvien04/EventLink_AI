import type { Evidence, Event, TicketStatus } from "../../contracts/eventlink.ts";
import type { ConcertObservation } from "../concerts/collector.ts";
import { verifiedNoticeIdentity } from "../concerts/notice-identity.ts";
import { one, sql, type SqlValue, type Statement, type WorkspaceDb } from "../db/client.ts";
import { moneyToMinor } from "../db/validation.ts";
import "./composition.ts";
import { getSmartNotificationStore, type ConcertNoticeSnapshot, type NoticeOfferHistory } from "./port.ts";
import { detectConcertNotices } from "./detector.ts";
import { approvalFor, durableCandidateStatements } from "./queue.ts";

type Source = {id:string;url:string;kind:"listing"|"event"};
type Baseline = {observed_at:string;current_json:string;previous_json:string|null;continuous:number};
export type PersistedNoticeOffer = {offerId:string;status:TicketStatus;priceMin:number|null;priceMax:number|null;currency:string|null;evidence:Evidence[]};
type Plan = {before:Statement[];after:Statement[];incomplete:boolean};

export function noticeSourceEnabled(db:WorkspaceDb,source:Source):boolean {return !!approvalFor(source)&&!!getSmartNotificationStore(db);}
function history(s:ConcertNoticeSnapshot|null):NoticeOfferHistory[] {
 return s?s.event.offers.map(o=>({
  sourceId:s.sourceId,sourceUrl:s.sourceUrl,occurrenceKey:s.occurrenceKey,direct:s.direct,complete:s.complete,
  eventId:s.event.id,offerId:o.id,category:o.category,observedAt:s.observedAt,priceMin:o.priceMin,
  priceMax:o.priceMax,currency:o.currency,status:o.status,evidence:s.event.evidence.filter(e=>o.evidenceIds.includes(e.id))
 })):[];
}
function invalidateStatement(source:Source,leaseToken:string,now:string,before?:string) {
 return sql("UPDATE workspace_concert_notice_snapshots SET continuous=0 WHERE source_id=? AND EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND enabled=1 AND lease_token=? AND lease_until>?)"+(before?" AND observed_at<?":""),
  source.id,source.id,leaseToken,now,...(before?[before]:[]));
}
/** Do not overwrite continuity of a snapshot that may have committed despite
 * an ambiguous HTTP acknowledgement. Older baselines still become gaps. */
export async function invalidateNoticeContinuity(db:WorkspaceDb,source:Source,leaseToken:string,now:string,before?:string) {
 if(noticeSourceEnabled(db,source))await db.query(invalidateStatement(source,leaseToken,now,before));
}

/** The Neon HTTP batch cannot branch on earlier result rows in application
 * code. A failed assertion MUST abort the entire transaction, not merely skip
 * a write. Use a checked SQL expression (SQLite variant is test-only).
 * Predicates are fixed server-authored SQL; all data is bound. */
function assertion(db:WorkspaceDb,predicate:string,...params:SqlValue[]):Statement {
 return sql(db.dialect==="postgres"
  ? "SELECT CAST(CASE WHEN ("+predicate+") THEN '1' ELSE 'notice_transaction_invariant_failed' END AS INTEGER) AS invariant_ok"
  : "SELECT CASE WHEN ("+predicate+") THEN 1 ELSE json_extract('notice_transaction_invariant_failed','$') END AS invariant_ok",...params);
}
function noticeLeaseGuard(db:WorkspaceDb,source:Source,token:string,now:string):Statement {
 return assertion(db,"EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND url=? AND kind='event' AND enabled=1 AND lease_token=? AND lease_until>?"+(db.dialect==="postgres"?" FOR UPDATE":"")+")",source.id,source.url,token,now);
}
const sameEvidence=(a:Evidence,b:Evidence)=>a.id===b.id&&a.url===b.url&&a.retrievedAt===b.retrievedAt&&a.sourceType===b.sourceType&&a.claim===b.claim&&a.excerpt===b.excerpt;

/** Prepare the exact handoff BEFORE catalog persistence. The caller executes
 * [before, catalog/evidence/offer, meta/history, after] as ONE serializable
 * transaction. No HTTP read or private recipient fanout occurs in that batch.
 * Pre-write assertions fence the baseline; post-write assertions verify exact
 * canonical evidence/history and force rollback on a mismatch. */
export async function prepareAtomicConcertNotice(db:WorkspaceDb,input:{
 source:Source;item:ConcertObservation;complete:boolean;knownAt:string|null;
 leaseToken:string;now:string;normalized:Event;names:string[];saleAt:string|null;
 offers:PersistedNoticeOffer[];
}):Promise<Plan>{
 const {source,item,complete,knownAt,leaseToken,now,normalized,names,saleAt,offers}=input;
 const before:Statement[]=[noticeLeaseGuard(db,source,leaseToken,now)];
 const incomplete=():Plan=>({before,after:[invalidateStatement(source,leaseToken,now)],incomplete:true});
 const approval=approvalFor(source);
 const identity=verifiedNoticeIdentity(source.id,item,complete,approval);
 if(!approval||!identity)return incomplete();
 const evidence=item.event.evidence;
 // Reject catalog normalization/offer history that could silently alter proof.
 if(!evidence.every(e=>normalized.evidence.some(p=>sameEvidence(p,e)))||
  item.event.offers.some(o=>!offers.some(p=>p.offerId===o.id&&p.status===o.status&&p.currency===o.currency&&
    p.priceMin===moneyToMinor(o.priceMin,o.currency??"VND","price")&&p.priceMax===moneyToMinor(o.priceMax,o.currency??"VND","price")&&
    p.evidence.length>0&&p.evidence.every(e=>evidence.some(v=>sameEvidence(e,v))))))return incomplete();
 const key=identity.occurrenceKey;
 const read=await one<Baseline>(db,"SELECT observed_at,current_json,previous_json,continuous FROM workspace_concert_notice_snapshots WHERE source_id=? AND occurrence_key=?",source.id,key);
 if(read&&read.observed_at>item.observedAt)return {before,after:[],incomplete:false};
 const prior=read?JSON.parse(read.current_json) as ConcertNoticeSnapshot:null;
 const replay=read?.observed_at===item.observedAt;
 if(replay&&read?.continuous===0)return {before,after:[],incomplete:false};
 // Recheck the optimistic reads under the serialized write transaction.
 // A concurrent discovery or changed baseline cannot fabricate first-seen.
 before.push(knownAt===null
  ? assertion(db,"NOT EXISTS(SELECT 1 FROM workspace_events WHERE id=?)",item.event.id)
  : assertion(db,"EXISTS(SELECT 1 FROM workspace_events WHERE id=? AND updated_at=?)",item.event.id,knownAt));
 before.push(read
  ? assertion(db,"EXISTS(SELECT 1 FROM workspace_concert_notice_snapshots WHERE source_id=? AND occurrence_key=? AND observed_at=? AND current_json=? AND previous_json IS NOT DISTINCT FROM ? AND continuous=?)",source.id,key,read.observed_at,read.current_json,read.previous_json,read.continuous)
  : assertion(db,"NOT EXISTS(SELECT 1 FROM workspace_concert_notice_snapshots WHERE source_id=? AND occurrence_key=?)",source.id,key));
 const firstSeenAt=prior?.firstSeenAt??(knownAt&&knownAt<item.observedAt?knownAt:item.observedAt);
 const verifiedOffers=item.event.offers.filter(o=>identity.offers.some(v=>v.offerId===o.id&&v.category===o.category));
 const verifiedEvidence=evidence.filter(e=>e.claim!=="ticket_status"||verifiedOffers.some(o=>o.evidenceIds.includes(e.id)));
 const current:ConcertNoticeSnapshot={sourceId:source.id,sourceUrl:source.url,occurrenceKey:key,direct:true,complete:true,
  observedAt:item.observedAt,firstSeenAt,event:{...item.event,offers:verifiedOffers,evidence:verifiedEvidence},
  artistNames:JSON.stringify(identity.artistKeys.map(a=>a.name))===JSON.stringify(names)?identity.artistKeys.map(a=>a.name):[],onSaleAt:saleAt};
 const previous=replay?(read.previous_json?JSON.parse(read.previous_json) as ConcertNoticeSnapshot:null):
  prior?{...prior,complete:prior.complete&&read!.continuous===1}:null;
 const currentJson=JSON.stringify(current),previousJson=previous?JSON.stringify(previous):null;
 if(replay&&currentJson!==read.current_json)return incomplete();
 const after:Statement[]=[];
 // Verify the actual result of the canonical upserts within the transaction:
 // no newer catalog row, conflicting evidence or same-time offer history may
 // be used as proof. Distinct-from comparisons handle nullable offer values.
 after.push(assertion(db,"EXISTS(SELECT 1 FROM workspace_concert_meta m JOIN workspace_events e ON e.id=m.event_id WHERE m.event_id=? AND m.source_id=? AND m.last_synced_at=? AND e.updated_at=? AND m.artist_names_json=? AND m.on_sale_at IS NOT DISTINCT FROM ?)",
  item.event.id,source.id,item.observedAt,item.observedAt,JSON.stringify(names),saleAt));
 const proofPredicates:string[]=[],proofParams:SqlValue[]=[];
 for(const e of evidence){
  proofPredicates.push("EXISTS(SELECT 1 FROM workspace_evidence WHERE event_id=? AND id=? AND url=? AND retrieved_at=? AND source_type=? AND claim=? AND excerpt IS NOT DISTINCT FROM ?)");
  proofParams.push(item.event.id,e.id,e.url,e.retrievedAt,e.sourceType,e.claim,e.excerpt);
 }
 for(const o of offers){
  proofPredicates.push("EXISTS(SELECT 1 FROM workspace_concert_observations WHERE source_id=? AND event_id=? AND offer_id=? AND observed_at=? AND status=? AND price_min IS NOT DISTINCT FROM ? AND price_max IS NOT DISTINCT FROM ? AND currency IS NOT DISTINCT FROM ? AND evidence_json=?)");
  proofParams.push(source.id,item.event.id,o.offerId,item.observedAt,o.status,o.priceMin,o.priceMax,o.currency,JSON.stringify(o.evidence));
 }
 if(proofPredicates.length)after.push(assertion(db,proofPredicates.join(" AND "),...proofParams));
 const candidates=detectConcertNotices({current,previous,history:history(previous),now})
  .filter(c=>c.kind!=="ARTIST_CONCERT_NEW"||knownAt===null||!!prior);

 after.push(sql(`INSERT INTO workspace_concert_notice_snapshots(source_id,occurrence_key,observed_at,current_json,previous_json,continuous)
  SELECT ?,?,?,?,?,1 WHERE EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND enabled=1 AND lease_token=? AND lease_until>?)
  ON CONFLICT(source_id,occurrence_key) DO UPDATE SET observed_at=excluded.observed_at,current_json=excluded.current_json,
  previous_json=excluded.previous_json,continuous=1
  WHERE workspace_concert_notice_snapshots.observed_at=? AND workspace_concert_notice_snapshots.continuous=? RETURNING occurrence_key`,
  source.id,key,item.observedAt,currentJson,previousJson,source.id,leaseToken,now,
  read?.observed_at??item.observedAt,read?.continuous??1));
 after.push(assertion(db,"EXISTS(SELECT 1 FROM workspace_concert_notice_snapshots WHERE source_id=? AND occurrence_key=? AND observed_at=? AND current_json=? AND previous_json IS NOT DISTINCT FROM ? AND continuous=1)",source.id,key,item.observedAt,currentJson,previousJson));
 after.push(...durableCandidateStatements({source,propertyId:approval.propertyId,occurrenceKey:key,observedAt:item.observedAt,currentJson,previousJson,sourceLease:leaseToken,now,candidates}));
 return {before,after,incomplete:false};
}
