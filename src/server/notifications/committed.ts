import type { Evidence } from "../../contracts/eventlink.ts";
import type { ConcertObservation } from "../concerts/collector.ts";
import { verifiedNoticeIdentity, type ApprovedOccurrenceContract } from "../concerts/notice-identity.ts";
import { occurrencePropertyId } from "../concerts/identity-primitives.ts";
import { one, sql, type WorkspaceDb } from "../db/client.ts";
import { moneyToMinor } from "../db/validation.ts";
import "./composition.ts";
import { getSmartNotificationStore, type ConcertNoticeSnapshot, type NoticeOfferHistory } from "./port.ts";
import { processConcertNotices } from "./detector.ts";

type Source = {id:string;url:string;kind:"listing"|"event"};
type Baseline = {observed_at:string;current_json:string;previous_json:string|null;continuous:number};

/** Strict, explicit Lead approval of the exact B #26 contract. Empty,
 * malformed or ambiguous configuration never authorizes a source. */
function approvalFor(source:Source):ApprovedOccurrenceContract|undefined {
 if(process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED!=="1"||source.kind!=="event")return;
 const raw=process.env.EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS??"";
 if(!raw||raw.length>16384)return;
 try{
  const entries:unknown=JSON.parse(raw);
  if(!Array.isArray(entries)||entries.length>50)return;
  const matches=entries.filter((a):a is ApprovedOccurrenceContract=>!!a&&typeof a==="object"&&a.sourceId===source.id&&a.sourceUrl===source.url);
  if(matches.length===1&&occurrencePropertyId(matches[0].propertyId))return matches[0];
 }catch{/* fail closed */}
}
export function noticeSourceEnabled(db:WorkspaceDb,source:Source):boolean {return !!approvalFor(source)&&!!getSmartNotificationStore(db);}
function history(s:ConcertNoticeSnapshot|null):NoticeOfferHistory[] {
 return s?s.event.offers.map(o=>({
  sourceId:s.sourceId,sourceUrl:s.sourceUrl,occurrenceKey:s.occurrenceKey,direct:s.direct,complete:s.complete,
  eventId:s.event.id,offerId:o.id,category:o.category,observedAt:s.observedAt,priceMin:o.priceMin,
  priceMax:o.priceMax,currency:o.currency,status:o.status,evidence:s.event.evidence.filter(e=>o.evidenceIds.includes(e.id))
 })):[];
}
/** Invalidate continuity after an incomplete/unknown/missing observation;
 * never skip over it to resurrect an older price or stock baseline. */
export async function invalidateNoticeContinuity(db:WorkspaceDb,source:Source,leaseToken:string,now:string) {
 if(noticeSourceEnabled(db,source))await db.query(sql("UPDATE workspace_concert_notice_snapshots SET continuous=0 WHERE source_id=? AND EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND enabled=1 AND lease_token=? AND lease_until>?)",source.id,source.id,leaseToken,now));
}
/** Call only after canonical catalog + metadata/history committed under the
 * source lease. Exact current provenance is rechecked in durable storage.
 * No provider calls or inferred occurrence identity. */
export async function processCommittedConcertObservation(db:WorkspaceDb,source:Source,item:ConcertObservation,complete:boolean,knownAt:string|null,leaseToken:string,now:string) {
 if(!noticeSourceEnabled(db,source))return;
 const store=getSmartNotificationStore(db);
 if(!store)return;
 const identity=verifiedNoticeIdentity(source.id,item,complete,approvalFor(source));
 if(!identity){await invalidateNoticeContinuity(db,source,leaseToken,now);throw new Error("NOTICE_OCCURRENCE_UNREVIEWED");}
 const key=identity.occurrenceKey;
 // Verify the exact source/observation, lease, and canonical evidence has
 // committed, not merely an extractor object or a successful HTTP response.
 const meta=await one<{artist_names_json:string;on_sale_at:string|null;evidence_json:string}>(db,`SELECT m.artist_names_json,m.on_sale_at,m.evidence_json FROM workspace_concert_meta m
  JOIN workspace_concert_sources s ON s.id=m.source_id JOIN workspace_events e ON e.id=m.event_id
  WHERE m.event_id=? AND m.source_id=? AND m.last_synced_at=? AND e.updated_at=? AND s.enabled=1 AND s.lease_token=? AND s.lease_until>?`,
  item.event.id,source.id,item.observedAt,item.observedAt,leaseToken,now);
 if(!meta){await invalidateNoticeContinuity(db,source,leaseToken,now);throw new Error("NOTICE_COMMIT_UNVERIFIED");}
 const evidenceRows=await db.query<{id:string;url:string;retrieved_at:string;source_type:string;claim:string;excerpt:string|null}>(sql(
  "SELECT id,url,retrieved_at,source_type,claim,excerpt FROM workspace_evidence WHERE event_id=? AND retrieved_at=?",item.event.id,item.observedAt));
 const persisted=new Map(evidenceRows.rows.map(e=>[e.id,e]));
 const evidence:Evidence[]=item.event.evidence.filter(e=>{
  const p=persisted.get(e.id);
  return p&&p.url===e.url&&p.retrieved_at===e.retrievedAt&&p.source_type===e.sourceType&&p.claim===e.claim&&p.excerpt===e.excerpt;
 });
 if(!evidence.some(e=>e.id===identity.occurrenceEvidenceId)||evidence.length!==item.event.evidence.length){
  await invalidateNoticeContinuity(db,source,leaseToken,now);throw new Error("NOTICE_PROOF_INCOMPLETE");
 }
 // Exact persisted offer observations (including UNKNOWN) must agree with
 // current values before a transition is eligible. No source-less history.
 const offers=await db.query<{offer_id:string;status:string;price_min:number|null;price_max:number|null;currency:string|null;evidence_json:string}>(sql(
  "SELECT offer_id,status,price_min,price_max,currency,evidence_json FROM workspace_concert_observations WHERE source_id=? AND event_id=? AND observed_at=?",
  source.id,item.event.id,item.observedAt));
 if(item.event.offers.some(o=>!offers.rows.some(p=>p.offer_id===o.id&&p.status===o.status&&
   p.currency===o.currency&&p.price_min===moneyToMinor(o.priceMin,o.currency??"VND","price")&&
   p.price_max===moneyToMinor(o.priceMax,o.currency??"VND","price")&&
   (JSON.parse(p.evidence_json) as Evidence[]).every(e=>evidence.some(current=>current.id===e.id&&current.excerpt===e.excerpt&&current.url===e.url&&current.retrievedAt===e.retrievedAt))))){
  await invalidateNoticeContinuity(db,source,leaseToken,now);throw new Error("NOTICE_PROOF_INCOMPLETE");
 }
 const read=await one<Baseline>(db,"SELECT observed_at,current_json,previous_json,continuous FROM workspace_concert_notice_snapshots WHERE source_id=? AND occurrence_key=?",source.id,key);
 if(read&&read.observed_at>item.observedAt)return;
 const prior=read?JSON.parse(read.current_json) as ConcertNoticeSnapshot:null;
 const replay=read?.observed_at===item.observedAt;
 if(replay&&read?.continuous===0)return;
 // No historical backfill: existing canonical catalog rows predate the first
 // supported snapshot. Mark gaps explicitly. A repeated exact observation
 // retains its immediate previous snapshot for idempotent replay.
 const firstSeenAt=prior?.firstSeenAt??(knownAt&&knownAt<item.observedAt?knownAt:item.observedAt);
 // B's exact offer list excludes placeholder admission and ambiguous
 // categories. Keep independent lifecycle evidence even without offers.
 const verifiedOffers=item.event.offers.filter(o=>identity.offers.some(v=>v.offerId===o.id&&v.category===o.category));
 const verifiedEvidence=evidence.filter(e=>e.claim!=="ticket_status"||verifiedOffers.some(o=>o.evidenceIds.includes(e.id)));
 const current:ConcertNoticeSnapshot={sourceId:source.id,sourceUrl:source.url,occurrenceKey:key,direct:true,complete:true,
  observedAt:item.observedAt,firstSeenAt,event:{...item.event,offers:verifiedOffers,evidence:verifiedEvidence},artistNames:JSON.stringify(identity.artistKeys.map(a=>a.name))===JSON.stringify(JSON.parse(meta.artist_names_json))?identity.artistKeys.map(a=>a.name):[],onSaleAt:meta.on_sale_at};
 const previous=replay?(read.previous_json?JSON.parse(read.previous_json) as ConcertNoticeSnapshot:null):
  prior?{...prior,complete:prior.complete&&read!.continuous===1}:null;
 if(replay&&JSON.stringify(current)!==read.current_json)return;
 const done=await db.query(sql(`INSERT INTO workspace_concert_notice_snapshots(source_id,occurrence_key,observed_at,current_json,previous_json,continuous)
  SELECT ?,?,?,?,?,1 WHERE EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND enabled=1 AND lease_token=? AND lease_until>?)
  ON CONFLICT(source_id,occurrence_key) DO UPDATE SET observed_at=excluded.observed_at,current_json=excluded.current_json,
  previous_json=excluded.previous_json,continuous=1
  WHERE workspace_concert_notice_snapshots.observed_at=? AND workspace_concert_notice_snapshots.continuous=? RETURNING occurrence_key`,
  source.id,key,item.observedAt,JSON.stringify(current),previous?JSON.stringify(previous):null,source.id,leaseToken,now,
  read?.observed_at??item.observedAt,read?.continuous??1));
 if(!done.rows.length)return;
 await processConcertNotices({current,previous,history:history(previous),now},store);
}
