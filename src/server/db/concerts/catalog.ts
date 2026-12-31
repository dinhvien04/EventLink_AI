import { catalogCityFilter, foldCatalog } from "../catalog-search.ts";
import { reportCatalogFailure } from "../catalog-diagnostics.ts";
import type { ConcertCatalogResponse, ConcertHistoryResponse, ConcertItem, Evidence, TicketStatus } from "../../../contracts/eventlink.ts";
import { getCatalogEvents } from "../catalog.ts";
import { getWorkspaceDb, one, rows, sql, WorkspaceError, type SqlValue, type WorkspaceDb } from "../client.ts";
import { trusted } from "../../events/extraction.ts";
import { reviewedScheduleUrls } from "../../events/reviewed-schedule-urls.ts";
import { isManualScheduleUrl,manualCatalogTrust } from "../../events/manual-catalog-trust.ts";
import { activeCatalogWindow } from "../catalog-lifecycle.ts";
import { publicCatalogEvent } from "../../events/catalog-view.ts";
import { canonicalUrl } from "../../search/url.ts";
import { authoritative, currentEvidence } from "../catalog.ts";
import { failure, success } from "../session.ts";
import { instant, minorToMoney, nowIso } from "../validation.ts";
import { sameSaleProof, verifiedSaleStart } from "./sale-evidence.ts";

const invalid=()=>new WorkspaceError("BAD_REQUEST","Invalid concert catalog query.",400);
const eventId=(v:unknown):v is string=>typeof v==="string"&&/^event_[0-9a-f]{24}$/.test(v);
const offerId=(v:unknown):v is string=>typeof v==="string"&&/^offer_[0-9a-f]{24}$/.test(v);
function dateBoundary(v:string,end=false){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v))throw invalid();
 const d=new Date(v+"T00:00:00.000Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw invalid();
 // EventLink Concert MVP uses Vietnam civil dates (UTC+07).
 return new Date(d.getTime()-7*3600000+(end?86400000:0)).toISOString();
}
function params(req:Request,allowed:string[]){
 const p=new URL(req.url).searchParams;
 for(const key of p.keys())if(!allowed.includes(key)||p.getAll(key).length!==1)throw invalid();
 return p;
}
function term(p:URLSearchParams,k:string){
 const v=p.get(k)?.trim()??"";
 if(v.length>120||/[\u0000-\u001f\u007f]/u.test(v))throw invalid();
 return v;
}
const like=(s:string)=>"%"+s.replace(/[!%_]/g,m=>"!"+m)+"%";
type Cursor={start:string|null;id:string};
function parseCursor(raw:string):Cursor{
 try{
  if(raw.length>300||!(/^[\w-]+$/).test(raw))throw invalid();
  const c=JSON.parse(Buffer.from(raw,"base64url").toString("utf8")) as Cursor;
  if(!c||Object.keys(c).length!==2||!eventId(c.id)||!(c.start===null||typeof c.start==="string"))throw invalid();
  const cursor={id:c.id,start:instant(c.start,"cursor")};
  if(encodeCursor(cursor)!==raw)throw invalid();
  return cursor;
 }catch{throw invalid();}
}
function encodeCursor(c:Cursor){return Buffer.from(JSON.stringify(c)).toString("base64url");}
type CatalogRow={id:string;starts_at:string|null;artist_names_json:string|null;on_sale_at:string|null;last_synced_at:string|null;evidence_json:string|null};
function parsedEvidence(value:string|null,now:string,strict=false):Evidence[]{
 if(!value)return [];
 try{
  const list=JSON.parse(value) as Evidence[];
  if(!Array.isArray(list))return [];
  const valid=list.filter(e=>!!e&&typeof e.id==="string"&&typeof e.title==="string"&&typeof e.claim==="string"&&authoritative(e.sourceType)&&typeof e.retrievedAt==="string"&&Number.isFinite(Date.parse(e.retrievedAt))&&Date.parse(e.retrievedAt)<=Date.parse(now)&&typeof e.url==="string"&&canonicalUrl(e.url)?.startsWith("https://")).slice(0,12).map(e=>({id:e.id,title:e.title,url:e.url,sourceType:e.sourceType,claim:e.claim,retrievedAt:e.retrievedAt,excerpt:e.excerpt??null,limitations:e.limitations??null}));
  return strict&&valid.length!==list.length?[]:valid;
 }catch{return [];}
}
function parseArtists(raw:string|null):string[]{
 // Optional metadata is stored as text. A malformed value must not take down a page.
 try{
  const names:unknown=JSON.parse(raw??"[]");
  return Array.isArray(names)?names.filter((x):x is string=>typeof x==="string").slice(0,20):[];
 }catch{return [];}
}
function concertQuery(req:Request){
 const p=params(req,["keyword","city","from","to","cursor","limit"]);
 const keyword=term(p,"keyword"),city=term(p,"city"),from=p.get("from"),to=p.get("to");
 const rawLimit=p.get("limit")??"20";
 if(!/^\d{1,2}$/.test(rawLimit))throw invalid();
 const limit=Number(rawLimit);if(limit<1||limit>40)throw invalid();
 const start=from?dateBoundary(from):null,end=to?dateBoundary(to,true):null;
 if(start&&end&&start>=end)throw invalid();
 const rawCursor=p.get("cursor"),cursor=rawCursor===null?null:parseCursor(rawCursor);
 return {keyword,city,start,end,limit,cursor};
}
export async function listConcerts(db:WorkspaceDb,req:Request,now=nowIso()):Promise<ConcertCatalogResponse>{
 return readConcerts(db,concertQuery(req),now);
}
async function readConcerts(db:WorkspaceDb,query:ReturnType<typeof concertQuery>,now:string):Promise<ConcertCatalogResponse>{
 const {keyword,city,start,end,limit,cursor}=query;
 const where=["e.category='concert'"],args:SqlValue[]=[];
 // Exact checked-in manual schedule grants can be revoked without deleting
 // records. Do not leak a revoked manual occurrence as an unverified card.
 const revoked=reviewedScheduleUrls.filter(url=>!isManualScheduleUrl(url));
 if(revoked.length){where.push("(e.official_url IS NULL OR e.official_url NOT IN ("+revoked.map(()=>"?").join(",")+"))");args.push(...revoked);}
 // Neon migration 0007 and the isolated fixture provide the fold function.
 // D1 has no custom SQL functions, retain its literal matching behavior.
 const fold=db.dialect!=="sqlite";
 if(keyword){
  const normalized=fold?foldCatalog(keyword):"";
  if(normalized){
   where.push("(workspace_catalog_fold(e.title) LIKE ? OR workspace_catalog_fold(m.artist_names_json) LIKE ?)");
   args.push(like(normalized),like(normalized));
  }else{
   where.push("(lower(e.title) LIKE lower(?) ESCAPE '!' OR lower(COALESCE(m.artist_names_json,'')) LIKE lower(?) ESCAPE '!')");
   args.push(like(keyword),like(keyword));
  }
 }
 if(city){
  if(fold){
   const {predicate,aliases}=catalogCityFilter(city);
   where.push(predicate);args.push(...aliases);
  }else{where.push("lower(e.city)=lower(?)");args.push(city);}
 }
 if(start){where.push("e.starts_at>=?");args.push(start);}
 if(end){where.push("e.starts_at<?");args.push(end);}
 const active=activeCatalogWindow(now);where.push(active.sql);args.push(...(active.params??[]));
 if(cursor){
  if(cursor.start===null){where.push("(e.starts_at IS NULL AND e.id>?)");args.push(cursor.id);}
  else{where.push("(e.starts_at IS NULL OR e.starts_at>? OR (e.starts_at=? AND e.id>?))");args.push(cursor.start,cursor.start,cursor.id);}
 }
 const [page,sync]=await db.batch([
  sql(`SELECT e.id,e.starts_at,m.artist_names_json,m.on_sale_at,m.last_synced_at,m.evidence_json
 FROM workspace_events e LEFT JOIN workspace_concert_meta m ON m.event_id=e.id
 WHERE ${where.join(" AND ")} ORDER BY e.starts_at ASC NULLS LAST,e.id LIMIT ?`,...args,limit+1),
  sql("SELECT MAX(last_success_at) AS last_success_at FROM workspace_concert_sources"),
 ]);
 const result=page.rows as CatalogRow[];
 const trust=manualCatalogTrust();
 const selected=result.slice(0,limit), catalog=await getCatalogEvents(db,selected.map(e=>e.id),now);
 const byId=new Map(catalog.map(e=>[e.id,e]));
 const items:ConcertItem[]=selected.flatMap(row=>{
  const event=byId.get(row.id);if(!event)return [];
  const parsed=parsedEvidence(row.evidence_json,now,true);
  const evidence=isManualScheduleUrl(event.officialUrl)?[]:currentEvidence(parsed,trust);
  const artistNames=evidence.some(e=>e.claim==="artist_names")?parseArtists(row.artist_names_json):[];
  const projected=publicCatalogEvent(event,now,trust);
  const sale=verifiedSaleStart(row.on_sale_at,evidence,row.last_synced_at);
  // Only the reviewed matching metadata snapshot can support a reminder.
  // Older stored claims remain in the database but are not current sale evidence.
  const currentSale=sale&&sale.proof.every(p=>projected.evidence.some(e=>sameSaleProof(p,e)))?sale:null;
  projected.evidence=projected.evidence.filter(e=>e.claim!=="ticket_sale_start"||
   currentSale?.proof.some(p=>sameSaleProof(p,e)));
  const retainedIds=new Set(projected.evidence.map(e=>e.id));
  projected.offers=projected.offers.map(o=>({...o,evidenceIds:o.evidenceIds.filter(id=>retainedIds.has(id)),
   bookingUrl:o.bookingUrl&&trusted(trust.sourceType(o.bookingUrl))&&o.evidenceIds.some(id=>projected.evidence.some(e=>e.id===id&&authoritative(e.sourceType)))?o.bookingUrl:null}));
  if(projected.officialUrl&&!trusted(trust.sourceType(projected.officialUrl)))projected.officialUrl=null;
  return [{event:projected,artistNames,onSaleAt:currentSale?.at??null,lastSyncedAt:row.last_synced_at}];
 });
 const last=selected.at(-1);
 return {items,nextCursor:result.length>limit&&last?encodeCursor({id:last.id,start:last.starts_at}):null,lastSuccessfulSyncAt:(sync.rows[0]?.last_success_at as string|null)??null};
}
type ObservationRow={observed_at:string;price_min:number|null;price_max:number|null;currency:string|null;status:TicketStatus;evidence_json:string};
export async function concertHistory(db:WorkspaceDb,req:Request,id:string,now=nowIso(),catalog=false):Promise<ConcertHistoryResponse>{
 const p=params(req,["offerId"]),offer=p.get("offerId");
 if(!eventId(id)||!offerId(offer))throw invalid();
 if(!await one(db,"SELECT o.id FROM workspace_offers o JOIN workspace_events e ON e.id=o.event_id WHERE "+(catalog?"":"e.category='concert' AND ")+"e.id=? AND o.id=?",id,offer))throw new WorkspaceError("NOT_FOUND","Concert or ticket offer not found.",404);
 const result=await rows<ObservationRow>(db,"SELECT observed_at,price_min,price_max,currency,status,evidence_json FROM workspace_concert_observations WHERE event_id=? AND offer_id=? AND observed_at<=? ORDER BY observed_at DESC,source_id LIMIT 60",id,offer,now);
 return {eventId:id,offerId:offer,observations:result.reverse().map(row=>{
  const parsed=parsedEvidence(row.evidence_json,now,true),evidence=currentEvidence(parsed);
  const supported=evidence.length>0&&parsed.length===evidence.length;
  const price=supported&&evidence.some(e=>["ticket_offer","free_admission"].includes(e.claim)),status=supported&&evidence.some(e=>["ticket_status","registration_status","event_closed"].includes(e.claim));
  return {observedAt:row.observed_at,priceMin:price?minorToMoney(row.price_min,row.currency??"VND"):null,priceMax:price?minorToMoney(row.price_max,row.currency??"VND"):null,currency:price?row.currency:null,status:status?row.status:"UNKNOWN",evidence};
 })};
}
export function createConcertControllers(getDb= getWorkspaceDb){
 return {list:async(req:Request)=>{
  let stage:"database_config"|"database_read"="database_config";
  try{
   const query=concertQuery(req);
   const db=getDb();
   stage="database_read";
   return success(await readConcerts(db,query,nowIso()));
  }catch(e){
   if(e instanceof WorkspaceError&&e.status<500)return failure(e);
   reportCatalogFailure("concerts",stage,e);
   return failure(new WorkspaceError("WORKSPACE_UNAVAILABLE","Concert catalog unavailable.",503));
  }
 },history:async(req:Request,id:string)=>{try{return success(await concertHistory(getDb(),req,id));}catch(e){return failure(e);}}};
}
export const concertControllers=createConcertControllers();
