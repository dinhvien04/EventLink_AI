import { createHash } from "node:crypto";
import type { Event, TicketOffer } from "../../contracts/eventlink.ts";
import { canonicalUrl } from "../search/url.ts";
import { isManualScheduleUrl,isReviewedSecondaryScheduleUrl,manualCatalogTrust } from "../events/manual-catalog-trust.ts";
import { suspiciousText } from "../search/types.ts";
import { authoritative,catalogEventStatements,evidenceInput,fresh,reserveCatalogIngest,statusEvidenceMatches } from "./catalog.ts";
import { one,sql,WorkspaceError,type SqlValue,type WorkspaceDb } from "./client.ts";
import { array,bad,id,instant,json,moneyToMinor,obj,string } from "./validation.ts";
import { verifiedSaleStart } from "./concerts/sale-evidence.ts";

type Source={id:string;url:string;kind:string;enabled:number};
type Ledger={event_id:string;revision_sha:string;observed_at:string};
export interface ReviewedCatalogItem {
 sourceId:string; occurrenceKey:string; observedAt:string; event:Event;
 artistNames?:string[]; onSaleAt?:string|null;
}
export interface ReviewedCatalogManifest { version:1; reviewRef:string; items:ReviewedCatalogItem[] }
const categories=new Set(["education","career","community","culture","exhibition","sports","concert","esports","other"]);
const conflict=()=>new WorkspaceError("CATALOG_IMPORT_CONFLICT","Occurrence or observation conflicts with the existing catalog; manual review required.",409);
const unreviewed=()=>new WorkspaceError("SOURCE_NOT_REVIEWED","Reviewed source or evidence is missing.",403);
const canonicalJson=(v:unknown):string=>Array.isArray(v)?"["+v.map(canonicalJson).join(",")+"]":v!==null&&typeof v==="object"?"{"+Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+":"+canonicalJson(x)).join(",")+"}":JSON.stringify(v);
function invariant(db:WorkspaceDb,predicate:string,...params:SqlValue[]){
 return sql(db.dialect==="postgres"?"SELECT CAST(CASE WHEN ("+predicate+") THEN '1' ELSE 'catalog_import_conflict' END AS INTEGER)":"SELECT CASE WHEN ("+predicate+") THEN 1 ELSE json_extract('catalog_import_conflict','$') END",...params);
}
function exactKeys(v:Record<string,unknown>,keys:string[]){
 if(Object.keys(v).some(k=>!keys.includes(k)))bad("Unsupported catalog import field.");
}
function normalizeItem(input:unknown,source:Source,now:string){
 const x=obj(input);exactKeys(x,["sourceId","occurrenceKey","observedAt","event","artistNames","onSaleAt"]);
 const occurrenceKey=string(x.occurrenceKey,"occurrenceKey",160), at=instant(x.observedAt,"observedAt");
 if(!at||at>now)throw unreviewed();
 const raw=obj(x.event);
 exactKeys(raw,["id","title","category","organizer","startsAt","endsAt","timezone","venue","city","country","officialUrl","offers","accessibility","evidence","registrationConditions","description"]);
 const trust=manualCatalogTrust(),secondary=isReviewedSecondaryScheduleUrl(source.url);
 if(source.kind!=="event"||source.enabled!==0||canonicalUrl(source.url)!==source.url||(!secondary&&!authoritative(trust.sourceType(source.url)))||raw.officialUrl!==source.url)throw unreviewed();
 if(typeof raw.id!=="string"||!/^event_[a-f0-9]{24}$/.test(raw.id)||!categories.has(String(raw.category)))bad("Invalid canonical event identity.");
 if(suspiciousText(JSON.stringify(raw)))throw unreviewed();
 const evidence=array(raw.evidence,"evidence",40).map(evidenceInput);
 // A manual-only public schedule grant is not permission to reproduce ticket
 // inventory, prices, artist notices, or accessibility claims.
 const access=obj(raw.accessibility);
 if(isManualScheduleUrl(source.url)&&
    (array(raw.offers,"offers",20).length||raw.description!=null||raw.registrationConditions!=null||(secondary&&raw.organizer!=null)||(access.status!=="unknown"||access.details!==null||array(access.evidenceIds,"accessibility evidence",12).length>0)||evidence.some(e=>e.claim!=="event_identity"||e.url!==source.url)||
     array(x.artistNames??[],"artistNames",20).length||x.onSaleAt!=null))throw unreviewed();
 if(evidence.some(e=>canonicalUrl(e.url)!==e.url||(secondary?e.sourceType!=="secondary"||e.url!==source.url||e.claim!=="event_identity":!authoritative(e.sourceType)||trust.sourceType(e.url)!==e.sourceType)||!fresh(e.retrievedAt,at,120000)||e.claim==="discovery_listing"))throw unreviewed();
 if(!evidence.some(e=>e.url===source.url&&e.claim==="event_identity")||evidence.map(e=>e.retrievedAt).sort().at(-1)!==at)throw unreviewed();
 const offers=array(raw.offers,"offers",20).map(input=>{
  const o=obj(input);exactKeys(o,["id","category","seatingType","priceMin","priceMax","currency","status","bookingUrl","checkedAt","evidenceIds","explanation"]);
  if(typeof o.id!=="string"||!/^offer_[a-f0-9]{24}$/.test(o.id))bad("Invalid canonical offer identity.");
  const refs=array(o.evidenceIds,"evidenceIds",12).map(v=>id(v));
  if(refs.some(key=>!evidence.some(e=>e.id===key)))bad("Unknown evidence referenced.");
  const checked=instant(o.checkedAt,"checkedAt");
  if(!fresh(checked,at,120000))throw unreviewed();
  const related=evidence.filter(e=>refs.includes(e.id));
  const candidate=o as unknown as TicketOffer;
  const price=related.some(e=>["ticket_offer","free_admission"].includes(e.claim))&&typeof o.currency==="string";
  const status=related.some(e=>statusEvidenceMatches(candidate.status,e.claim))?candidate.status:"UNKNOWN";
  const booking=typeof o.bookingUrl==="string"&&canonicalUrl(o.bookingUrl)===o.bookingUrl&&authoritative(trust.sourceType(o.bookingUrl))&&related.some(e=>e.url===o.bookingUrl)?o.bookingUrl:null;
  return {...candidate,checkedAt:checked,evidenceIds:refs,priceMin:price?candidate.priceMin:null,priceMax:price?candidate.priceMax:null,currency:price?candidate.currency:null,status,bookingUrl:booking};
 });
 const sale=verifiedSaleStart(x.onSaleAt,evidence,at);
 if(x.onSaleAt!=null&&!sale||evidence.some(e=>e.claim==="ticket_sale_start")&&!sale)throw unreviewed();
 const names=array(x.artistNames??[],"artistNames",20).map(n=>string(n,"artist name",120));
 if(names.length&&!evidence.some(e=>e.claim==="artist_names"&&["performer.name=","_embedded.attractions.name="].some(prefix=>e.excerpt===prefix+names.join("; "))))throw unreviewed();
 const event={...raw,evidence,offers} as unknown as Event;
 const stmts=catalogEventStatements(event,at);
 return {event,at,occurrenceKey,names:[...new Set(names)],sale,stmts};
}
/** Operator-only import. A reviewed artifact and a pre-approved disabled registry
 * source are required. No public POST, crawler, cron, notifications or provider calls.
 * Each entry is atomic; earlier successful entries are retained if a later entry fails.
 * Replay the exact same artifact after an ambiguous response; never blindly retry writes. */
export async function importReviewedCatalog(db:WorkspaceDb,input:unknown,expectedReviewRef:string,now:string,mode:"reviewed"|"insert-only"="reviewed"){
 const manifest=obj(input);exactKeys(manifest,["version","reviewRef","items"]);
 const reviewRef=string(manifest.reviewRef,"reviewRef",200);
 if(manifest.version!==1||!/^https:\/\/github\.com\/dinhvien04\/EventLink_AI\/commit\/[a-f0-9]{40}$/.test(reviewRef)||reviewRef!==expectedReviewRef)throw unreviewed();
 const items=array(manifest.items,"items",12);
 if(!items.length)bad("Empty manifest.");
 const results:{eventId:string;status:"imported"|"replayed"|"stale"}[]=[];
 for(const item of items){
  const sourceId=id(obj(item).sourceId,"sourceId");
  const source=await one<Source>(db,"SELECT id,url,kind,enabled FROM workspace_concert_sources WHERE id=?",sourceId);
  if(!source)throw unreviewed();
  const {event,at,occurrenceKey,names,sale,stmts}=normalizeItem(item,source,now);
  const revision=createHash("sha256").update(canonicalJson(item)).digest("hex");
  const existing=await one<Ledger>(db,"SELECT event_id,revision_sha,observed_at FROM workspace_catalog_imports WHERE source_id=? AND occurrence_key=?",sourceId,occurrenceKey);
  if(existing&&existing.event_id!==event.id)throw conflict();
  if(existing?.revision_sha===revision){results.push({eventId:event.id,status:"replayed"});continue;}
  if(existing&&existing.observed_at>at){results.push({eventId:event.id,status:"stale"});continue;}
  if(existing?.observed_at===at)throw conflict();
  const guard=invariant(db,"EXISTS(SELECT 1 FROM workspace_concert_sources WHERE id=? AND url=? AND kind='event' AND enabled=0"+(db.dialect==="postgres"?" FOR UPDATE":"")+")",sourceId,source.url);
  const ledger=invariant(db,"NOT EXISTS(SELECT 1 FROM workspace_catalog_imports WHERE source_id=? AND ((occurrence_key=? AND (event_id<>? OR observed_at>=?)) OR (event_id=? AND occurrence_key<>?)))",sourceId,occurrenceKey,event.id,at,event.id,occurrenceKey);
  // Recovery batches may add an occurrence or replay it, never revise existing facts.
  const identity=mode==="insert-only"?invariant(db,"NOT EXISTS(SELECT 1 FROM workspace_events WHERE id=?)",event.id):invariant(db,"NOT EXISTS(SELECT 1 FROM workspace_events WHERE id=? AND (official_url IS NULL OR official_url<>? OR updated_at>=?))",event.id,source.url,at);
  // Never silently merge different IDs on weak title matches. Flag exact known
  // occurrence collisions for A/B reconciliation; distinct times are allowed.
  const dedup=event.startsAt&&event.city&&event.venue?invariant(db,"NOT EXISTS(SELECT 1 FROM workspace_events WHERE id<>? AND starts_at=? AND workspace_catalog_fold(title)=workspace_catalog_fold(?) AND workspace_catalog_fold(city)=workspace_catalog_fold(?) AND workspace_catalog_fold(venue)=workspace_catalog_fold(?))",event.id,event.startsAt,event.title,event.city,event.venue):null;
  // An omitted offer is no longer confirmed by this reviewed observation.
  // Keep stable IDs and history (including watch references), but clear current claims.
  const omitted=event.offers.map(o=>o.id);
  stmts.push(sql("UPDATE workspace_offers SET status='UNKNOWN',price_min=NULL,price_max=NULL,currency=NULL,booking_url=NULL,checked_at=?,evidence_ids_json='[]' WHERE event_id=? AND (checked_at IS NULL OR checked_at<=?)"+(omitted.length?" AND id NOT IN ("+omitted.map(()=>"?").join(",")+")":""),at,event.id,at,...omitted));
  if(event.category==="concert"){
   stmts.push(sql(`INSERT INTO workspace_concert_meta(event_id,source_id,artist_names_json,on_sale_at,evidence_json,last_synced_at) VALUES(?,?,?,?,?,?)
   ON CONFLICT(event_id) DO UPDATE SET source_id=excluded.source_id,artist_names_json=excluded.artist_names_json,on_sale_at=excluded.on_sale_at,evidence_json=excluded.evidence_json,last_synced_at=excluded.last_synced_at
   WHERE workspace_concert_meta.last_synced_at<excluded.last_synced_at`,event.id,sourceId,json(names),sale?.at??null,json([...(sale?.proof??[]),...event.evidence.filter(e=>e.claim==="artist_names")].slice(0,12)),at));
  }
  for(const offer of event.offers){
   const proof=event.evidence.filter(e=>offer.evidenceIds.includes(e.id));
   if(!proof.length)continue;
   stmts.push(sql(`INSERT INTO workspace_concert_observations(source_id,event_id,offer_id,observed_at,price_min,price_max,currency,status,evidence_json) VALUES(?,?,?,?,?,?,?,?,?)
   ON CONFLICT(source_id,event_id,offer_id,observed_at) DO NOTHING`,sourceId,event.id,offer.id,at,
   moneyToMinor(offer.priceMin,offer.currency??"VND","priceMin"),moneyToMinor(offer.priceMax,offer.currency??"VND","priceMax"),offer.currency,offer.status,json(proof)));
  }
  stmts.push(sql(`INSERT INTO workspace_catalog_imports(source_id,occurrence_key,event_id,revision_sha,review_ref,observed_at,imported_at) VALUES(?,?,?,?,?,?,?)
   ON CONFLICT(source_id,occurrence_key) DO UPDATE SET revision_sha=excluded.revision_sha,review_ref=excluded.review_ref,observed_at=excluded.observed_at,imported_at=excluded.imported_at WHERE workspace_catalog_imports.observed_at<excluded.observed_at`,sourceId,occurrenceKey,event.id,revision,reviewRef,at,now));
  await reserveCatalogIngest(db,now);
  try{await db.batch([guard,ledger,identity,...(dedup?[dedup]:[]),...stmts]);}
  catch(error){
   // A concurrent identical import might have committed. Confirm via ledger;
   // never assume success or retry an ambiguous transaction.
   const committed=await one<Ledger>(db,"SELECT event_id,revision_sha,observed_at FROM workspace_catalog_imports WHERE source_id=? AND occurrence_key=?",sourceId,occurrenceKey);
   if(committed?.event_id===event.id&&committed.revision_sha===revision){results.push({eventId:event.id,status:"replayed"});continue;}
   throw error;
  }
  results.push({eventId:event.id,status:"imported"});
 }
 return results;
}
