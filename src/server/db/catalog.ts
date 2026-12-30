import { configuredTrust, type TrustPolicy } from "../events/extraction.ts";
import { canonicalUrl } from "../search/url.ts";
import { rows, sql, WorkspaceError } from "./client.ts";
import type { WorkspaceDb, Statement, SqlValue } from "./client.ts";
import { reserveQuota } from "./session.ts";
import { array,bad,currency,id,instant,json,moneyToMinor,minorToMoney,obj,optionalString,publicUrl,string,nowIso } from "./validation.ts";

import { TICKET_STATUSES } from "../../contracts/eventlink.ts";
import type { Event, Evidence, TicketOffer, TicketStatus, SourceType, SeatingType, AccessibilityInfo, SearchEventsResponse } from "../../contracts/eventlink.ts";
export type CatalogStatus=TicketStatus;
const SOURCE_TYPES=["official_organizer","authorized_seller","secondary","unknown"] as const;
export function ticketStatus(value:unknown):CatalogStatus {
  if(typeof value!=="string"||!TICKET_STATUSES.includes(value as CatalogStatus)) return bad("Invalid ticket status.");
  return value as CatalogStatus;
}
/** Match B's normalized explicit status claims. A price, identity or
 * accessibility observation alone never proves ticket availability. */
export function statusEvidenceMatches(status:TicketStatus,claim:string):boolean{
 if(claim==="ticket_status")return status!=="UNKNOWN";
 if(claim==="registration_status")return ["ON_SALE_UNVERIFIED","SOLD_OUT","CLOSED_OR_ENDED"].includes(status);
 return claim==="event_closed"&&status==="CLOSED_OR_ENDED";
}
export function authoritative(sourceType:unknown):boolean {
  return sourceType==="official_organizer"||sourceType==="authorized_seller";
}
export function fresh(at:string|null,now=nowIso(),maxAge=6*3600000):boolean{
  if(!at)return false;
  const t=Date.parse(at),n=Date.parse(now);
  return Number.isFinite(t)&&t<=n&&n-t<=maxAge;
}
const normalizedText=(value:unknown)=>typeof value==="string"?value.replace(/\s+/gu," ").trim():value;
export function evidenceInput(input:unknown){
  const x=obj(input,"evidence");
  const sourceType=string(x.sourceType,"sourceType");
  if(!SOURCE_TYPES.includes(sourceType as typeof SOURCE_TYPES[number]))return bad("Invalid evidence source type.");
  const url=publicUrl(x.url);
  const retrievedAt=instant(x.retrievedAt,"retrievedAt");
  if(!url||!retrievedAt)return bad("Evidence must include URL and observation timestamp.");
  const limitations=Array.isArray(x.limitations)?array(x.limitations,"limitations",10).map(v=>string(v,"limitation",300)).join("; "):optionalString(normalizedText(x.limitations),"limitations",2000);
  return {id:id(x.id,"evidence id"),url,title:string(normalizedText(x.title??url),"evidence title",2048),sourceType:sourceType as SourceType,retrievedAt,
    claim:string(normalizedText(x.claim),"claim",500),excerpt:optionalString(normalizedText(x.excerpt),"excerpt",1500),limitations};
}
type EvidenceRecord=Evidence;
type EventRow={id:string;title:string;category:string;organizer:string|null;starts_at:string|null;ends_at:string|null;timezone:string|null;venue:string|null;city:string|null;country:string|null;official_url:string|null;accessibility_json:string;updated_at:string};
type OfferRow={id:string;category:string;seating_type:string;price_min:number|null;price_max:number|null;currency:string|null;status:CatalogStatus;booking_url:string|null;checked_at:string|null;evidence_ids_json:string};
type EvidenceRow={id:string;url:string;title:string;source_type:string;retrieved_at:string;claim:string;excerpt:string|null;limitations:string|null};
function decodeEvidence(r:EvidenceRow):EvidenceRecord{
 return {id:r.id,url:r.url,title:r.title,sourceType:r.source_type as SourceType,retrievedAt:r.retrieved_at,claim:r.claim,excerpt:r.excerpt,limitations:r.limitations};
}
function parseOffer(input:unknown,evidence:Map<string,EvidenceRecord>,now:string){
 const x=obj(input,"offer");
 const evidenceIds=array(x.evidenceIds??[],"evidenceIds",12).map(v=>id(v,"evidence id"));
 if(evidenceIds.some(key=>!evidence.has(key)))return bad("Offer references missing evidence.");
 const checkedAt=instant(x.checkedAt,"checkedAt");
 let status=ticketStatus(x.status);
 if(status!=="UNKNOWN"&&(!fresh(checkedAt,now)||!evidenceIds.some(key=>{
   const e=evidence.get(key)!;return authoritative(e.sourceType)&&statusEvidenceMatches(status,e.claim)&&fresh(e.retrievedAt,now);
 }))) status="UNKNOWN";
 const c=x.currency==null?null:currency(x.currency);
 if(c===null&&(x.priceMin!=null||x.priceMax!=null)&&!(x.priceMin===0&&x.priceMax===0))return bad("Nonzero ticket prices require currency.");
 const priceMin=moneyToMinor(x.priceMin,c??"VND","priceMin"),priceMax=moneyToMinor(x.priceMax,c??"VND","priceMax");
 if(priceMin!==null&&priceMax!==null&&priceMin>priceMax)return bad("Price range is invalid.");
 const seatingType=x.seatingType??"unknown";
 if(!["standing","seated","unknown"].includes(String(seatingType)))return bad("Invalid seatingType.");
 return {id:id(x.id,"offer id"),category:string(x.category,"offer category",160),seatingType:String(seatingType),
 priceMin,priceMax,currency:c,status,bookingUrl:publicUrl(x.bookingUrl,"bookingUrl"),checkedAt,evidenceIds};
}
/** Trusted server-only catalog ingestion. Never call this from a client POST or AI-generated tool args.
 * B supplies normalized, source-verified events. This is not a source verifier.
 * Older observations cannot overwrite newer ones. D1 batches are transactional.
 */
export function catalogEventStatements(input:unknown,now=nowIso()):Statement[]{
 const x=obj(input,"event"),eventId=id(x.id,"event id");
 const evidence=array(x.evidence??[],"event evidence",40).map(evidenceInput);
 const evidenceMap=new Map(evidence.map(e=>[e.id,e]));
 if(evidenceMap.size!==evidence.length)return bad("Duplicate evidence IDs.");
 const offers=array(x.offers??[],"offers",20).map(o=>parseOffer(o,evidenceMap,now));
 if(new Set(offers.map(o=>o.id)).size!==offers.length)return bad("Duplicate offer IDs.");
 const startsAt=instant(x.startsAt,"startsAt"),endsAt=instant(x.endsAt,"endsAt");
 if(startsAt&&endsAt&&endsAt<startsAt)return bad("Event date range is invalid.");
 const supplied=x.accessibility==null?{}:obj(x.accessibility,"accessibility");
 const details=optionalString(supplied.details,"accessibility details",2000);
 const accessEvidence=array(supplied.evidenceIds??[],"accessibility evidenceIds",12).map(v=>id(v));
 const accessVerified=supplied.status==="verified"&&details!==null&&accessEvidence.some(key=>{const e=evidenceMap.get(key);return e&&authoritative(e.sourceType)&&e.claim==="accessibility"&&fresh(e.retrievedAt,now);});
 const accessibility:AccessibilityInfo=accessVerified?{status:"verified",details,evidenceIds:accessEvidence.filter(key=>evidenceMap.has(key))}:{status:"unknown",details:null,evidenceIds:[]};
 const observedAt=evidence.map(e=>e.retrievedAt).filter(t=>t<=now).sort().at(-1)??now;
 const stmts:Statement[]=[sql(`INSERT INTO workspace_events(id,title,category,organizer,starts_at,ends_at,timezone,venue,city,country,official_url,accessibility_json,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,category=excluded.category,
 organizer=excluded.organizer,starts_at=excluded.starts_at,ends_at=excluded.ends_at,timezone=excluded.timezone,venue=excluded.venue,
 city=excluded.city,country=excluded.country,official_url=excluded.official_url,accessibility_json=excluded.accessibility_json,updated_at=excluded.updated_at
 WHERE workspace_events.updated_at<=excluded.updated_at`,eventId,string(x.title,"title",300),string(x.category,"category",120),
 optionalString(x.organizer,"organizer",300),startsAt,endsAt,optionalString(x.timezone,"timezone",80),
 optionalString(x.venue,"venue",300),optionalString(x.city,"city",120),optionalString(x.country,"country",120),publicUrl(x.officialUrl,"officialUrl"),json(accessibility),observedAt)];
 // Multi-row upserts stay below D1's 100 bound-variable limit.
 const groupRows=(data:SqlValue[][],size:number,prefix:string,suffix:string)=>{
   for(let offset=0;offset<data.length;offset+=size){
     const chunk=data.slice(offset,offset+size);
     const placeholders=chunk.map(r=>"("+r.map(()=>"?").join(",")+")").join(",");
     stmts.push(sql(prefix+placeholders+suffix,...chunk.flat()));
   }
 };
 groupRows(evidence.map(e=>[e.id,eventId,e.url,e.title,e.sourceType,e.retrievedAt,e.claim,e.excerpt,e.limitations]),10,
 `INSERT INTO workspace_evidence(id,event_id,url,title,source_type,retrieved_at,claim,excerpt,limitations) VALUES`,
 ` ON CONFLICT(event_id,id) DO UPDATE SET url=excluded.url,title=excluded.title,source_type=excluded.source_type,
 retrieved_at=excluded.retrieved_at,claim=excluded.claim,excerpt=excluded.excerpt,limitations=excluded.limitations
 WHERE workspace_evidence.retrieved_at<=excluded.retrieved_at`);
 groupRows(offers.map(o=>[eventId,o.id,o.category,o.seatingType,o.priceMin,o.priceMax,o.currency,o.status,o.bookingUrl,o.checkedAt,json(o.evidenceIds)]),8,
 `INSERT INTO workspace_offers(event_id,id,category,seating_type,price_min,price_max,currency,status,booking_url,checked_at,evidence_ids_json) VALUES`,
 ` ON CONFLICT(event_id,id) DO UPDATE SET category=excluded.category,seating_type=excluded.seating_type,
 price_min=excluded.price_min,price_max=excluded.price_max,currency=excluded.currency,status=excluded.status,
 booking_url=excluded.booking_url,checked_at=excluded.checked_at,evidence_ids_json=excluded.evidence_ids_json
 WHERE workspace_offers.checked_at IS NULL OR excluded.checked_at>=workspace_offers.checked_at`);
 return stmts;
}
/** Charge once before the caller submits the atomic catalog batch. A failed
 * or ambiguous commit does not refund the existing abuse-control quota. */
export async function reserveCatalogIngest(db:WorkspaceDb,now:string):Promise<void>{
 if(!await reserveQuota(db,"catalog-ingest",200,now))throw new WorkspaceError("QUOTA_EXCEEDED","Catalog persistence daily budget exhausted.",429);
}
export async function persistCatalogEvent(db:WorkspaceDb,input:unknown,now=nowIso()):Promise<void>{
 const stmts=catalogEventStatements(input,now);
 await reserveCatalogIngest(db,now);
 await db.batch(stmts);
}
/** B/lead's trusted discovery boundary. Bounded and deduplicated; returns the
 * canonical IDs actually persisted, never a fabricated "saved" result.
 * A partial write can occur if a later event fails; callers must handle errors.
 */
export async function persistDiscoveryResult(db:WorkspaceDb,result:SearchEventsResponse,now=nowIso()):Promise<string[]>{
 const ids:string[]=[];
 for(const event of result.events.slice(0,12)){
   if(ids.includes(event.id))continue;
   await persistCatalogEvent(db,event,now);
   ids.push(event.id);
 }
 return ids;
}
export type CatalogEvent = Omit<Event,"offers"> & {offers:(TicketOffer & {priceSourceAvailable:boolean;lastObservedStatus:TicketStatus})[]};
/** Current source authority is checked at the read boundary, not inferred from
 * persisted source_type. Keep old observations in storage for internal audit. */
export function currentEvidence(evidence: readonly Evidence[],trust:TrustPolicy=configuredTrust()):Evidence[]{
 return evidence.filter(e=>!!canonicalUrl(e.url)&&authoritative(e.sourceType)&&trust.sourceType(e.url)===e.sourceType);
}
export function currentCatalogAuthority(event:CatalogEvent,trust:TrustPolicy=configuredTrust()):CatalogEvent{
 const evidence=currentEvidence(event.evidence,trust), ids=new Set(evidence.map(e=>e.id));
 const canonical=canonicalUrl(event.officialUrl);
 const officialUrl=canonical&&evidence.some(e=>canonicalUrl(e.url)===canonical)?canonical:null;
 const offers=event.offers.map(o=>{
  const evidenceIds=o.evidenceIds.filter(id=>ids.has(id));
  // A revoked/missing cited observation may have supplied any field; never
  // reattribute its price or stock to another merely related observation.
  const supported=!!officialUrl&&evidenceIds.length>0&&evidenceIds.length===o.evidenceIds.length;
  const booking=canonicalUrl(o.bookingUrl);
  const bookingUrl=supported&&booking&&evidence.some(e=>canonicalUrl(e.url)===booking&&evidenceIds.includes(e.id))?booking:null;
  return {...o,evidenceIds,bookingUrl,...(!supported?{status:"UNKNOWN" as const,lastObservedStatus:"UNKNOWN" as const,priceMin:null,priceMax:null,currency:null,priceSourceAvailable:false}: {})};
 });
 const access=event.accessibility;
 const accessibility=officialUrl&&access.evidenceIds.length>0&&access.evidenceIds.every(id=>ids.has(id))?access:{status:"unknown" as const,details:null,evidenceIds:[]};
 return {...event,officialUrl,offers,evidence,accessibility};
}
export async function getTrustedCatalogEvent(db:WorkspaceDb,eventId:string,now=nowIso(),trust:TrustPolicy=configuredTrust()){
 const event=await getCatalogEvent(db,eventId,now);
 return event?currentCatalogAuthority(event,trust):null;
}
export async function getCatalogEvent(db:WorkspaceDb,eventId:string,now=nowIso()):Promise<CatalogEvent|null>{
 const [eventResult,offerResult,evidenceResult]=await db.batch([sql("SELECT * FROM workspace_events WHERE id=?",eventId),sql("SELECT * FROM workspace_offers WHERE event_id=? ORDER BY id LIMIT 20",eventId),
 sql("SELECT * FROM workspace_evidence WHERE event_id=? ORDER BY retrieved_at DESC LIMIT 100",eventId)]);
 const e=eventResult.rows[0] as EventRow|undefined;
 return e?decodeCatalog(e,offerResult.rows as unknown as OfferRow[],evidenceResult.rows as unknown as EvidenceRow[],now):null;
}
function decodeCatalog(e:EventRow,offerRows:OfferRow[],evidenceRows:EvidenceRow[],now:string):CatalogEvent{
 const evidence=evidenceRows.map(decodeEvidence);
 const evidenceMap=new Map(evidence.map(x=>[x.id,x]));
 const offers=offerRows.map(o=>{
   const evidenceIds=JSON.parse(o.evidence_ids_json) as string[];
   const trusted=fresh(o.checked_at,now,2*60_000)&&evidenceIds.some(key=>{const ev=evidenceMap.get(key);return ev&&authoritative(ev.sourceType)&&statusEvidenceMatches(o.status,ev.claim)&&fresh(ev.retrievedAt,now,2*60_000);});
   const priceSourceAvailable=fresh(o.checked_at,now)&&evidenceIds.some(key=>{const ev=evidenceMap.get(key);return ev&&authoritative(ev.sourceType)&&fresh(ev.retrievedAt,now)&&["ticket_offer","free_admission"].includes(ev.claim);});
   return {id:o.id,category:o.category,seatingType:o.seating_type as SeatingType,priceMin:minorToMoney(o.price_min,o.currency??"VND"),priceMax:minorToMoney(o.price_max,o.currency??"VND"),currency:o.currency,
     status:trusted?o.status:"UNKNOWN" as const,bookingUrl:o.booking_url,checkedAt:o.checked_at,evidenceIds,
     priceSourceAvailable,lastObservedStatus:o.status};
 });
 const rawAccess=JSON.parse(e.accessibility_json) as AccessibilityInfo;
 const accessIds=rawAccess.evidenceIds.filter(key=>evidenceMap.has(key));
 const accessFresh=rawAccess.status==="verified"&&rawAccess.details!==null&&accessIds.some(key=>{const ev=evidenceMap.get(key)!;return authoritative(ev.sourceType)&&ev.claim==="accessibility"&&fresh(ev.retrievedAt,now);});
 const accessibility:AccessibilityInfo=accessFresh?{status:"verified",details:rawAccess.details,evidenceIds:accessIds}:{status:"unknown",details:null,evidenceIds:[]};
 return {id:e.id,title:e.title,category:e.category,organizer:e.organizer,startsAt:e.starts_at,endsAt:e.ends_at,timezone:e.timezone,
 venue:e.venue,city:e.city,country:e.country,officialUrl:e.official_url,accessibility,
 offers,evidence};
}
/** One indexed bulk read for the bounded public concert listing (no N+1 network queries). */
export async function getCatalogEvents(db:WorkspaceDb,ids:readonly string[],now=nowIso()):Promise<CatalogEvent[]>{
 if(!ids.length)return [];
 if(ids.length>40)throw new WorkspaceError("INVALID_INPUT","Too many catalog events.");
 const placeholders=ids.map(()=>"?").join(",");
 const [events,offers,evidence]=await db.batch([
  sql("SELECT * FROM workspace_events WHERE id IN ("+placeholders+")",...ids),
  sql("SELECT * FROM (SELECT o.*,row_number() OVER(PARTITION BY event_id ORDER BY id) AS n FROM workspace_offers o WHERE event_id IN ("+placeholders+")) ranked WHERE n<=20 ORDER BY event_id,id",...ids),
  sql("SELECT * FROM (SELECT e.*,row_number() OVER(PARTITION BY event_id ORDER BY retrieved_at DESC,id) AS n FROM workspace_evidence e WHERE event_id IN ("+placeholders+")) ranked WHERE n<=100 ORDER BY event_id,retrieved_at DESC,id",...ids),
 ]);
 const byId=new Map((events.rows as unknown as EventRow[]).map(e=>[e.id,e]));
 const offerRows=Map.groupBy(offers.rows as unknown as (OfferRow & {event_id:string})[],o=>o.event_id);
 const evidenceRows=Map.groupBy(evidence.rows as unknown as (EvidenceRow & {event_id:string})[],e=>e.event_id);
 return ids.flatMap(id=>{const e=byId.get(id);return e?[decodeCatalog(e,offerRows.get(id)??[],evidenceRows.get(id)??[],now)]:[];});
}
export async function requireCatalogEvent(db:WorkspaceDb,eventId:string,now=nowIso()){
 const event=await getCatalogEvent(db,eventId,now);
 if(!event)throw new WorkspaceError("EVENT_NOT_FOUND","Event is not in the verified server catalog. Discover or verify it first.",404);
 return event;
}
/** Monitoring needs a durable reviewed official reference, not process-local
 * discovery cache or a URL supplied by the caller. B rechecks trust and SSRF. */
export async function requireWatchableCatalogEvent(db:WorkspaceDb,eventId:string,now=nowIso()){
 const event=currentCatalogAuthority(await requireCatalogEvent(db,eventId,now));
 if(!event.officialUrl||!event.evidence.some(e=>e.url===event.officialUrl&&authoritative(e.sourceType)))
   throw new WorkspaceError("OFFICIAL_SOURCE_UNAVAILABLE","No reviewed official event source is available for monitoring.",422);
 return event;
}
/** Narrow indexed candidate search; not a substitute for B's real discovery. */
export async function alternativeEventIds(db:WorkspaceDb,city:string,excluded:string,category:string,from:string,to:string):Promise<string[]>{
 const candidates=await rows<{id:string}>(db,`SELECT id FROM workspace_events WHERE ${db.dialect==="postgres"?"lower(city)=lower(?)":"city=?"} AND starts_at>=? AND starts_at<=? AND id<>? AND category=?
 ORDER BY starts_at,id LIMIT 5`,city,from,to,excluded,category);
 return candidates.map(e=>e.id);
}
