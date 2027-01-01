import { withinBudget } from "../events/budget.ts";
import {projectSessions,relationKeys,relationParams,relationsEnabled,type RelationFilter} from "./catalog-relations.ts";
import { interpret, standingOffers } from "./catalog-intent.ts";
import { mapPage, mapCursor, publicPoint, type MapFilter } from "./catalog-map.ts";
import type { CatalogSearchResponse, SearchEventsRequest } from "../../contracts/eventlink.ts";
import type { TrustPolicy } from "../events/extraction.ts";
import { catalogLocation, cities, foldCatalog } from "../../lib/catalog-location.ts";
import { publicCatalogEvent } from "../events/catalog-view.ts";
import { InputError, parseSearch } from "../events/validation.ts";
import { authoritative, getCatalogEvents } from "./catalog.ts";
import { rows, type SqlValue, type WorkspaceDb } from "./client.ts";
import { isReviewedSecondaryScheduleUrl,manualCatalogTrust } from "../events/manual-catalog-trust.ts";
import { reviewedSecondaryScheduleUrls } from "../events/reviewed-schedule-urls.ts";
import { activeCatalogWindow } from "./catalog-lifecycle.ts";

export const catalogEnabled = () => process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED === "1";
export { foldCatalog };
export function catalogCityFilter(city:string) {
 const {aliases, vietnamOnly: vn}=catalogLocation(city);
 return {
   predicate:"workspace_catalog_fold(e.city) IN ("+aliases.map(()=>"?").join(",")+")"+
     (vn?" AND (e.country IS NULL OR workspace_catalog_fold(e.country) IN ('vn','viet nam','vietnam'))":""),
   aliases,
 };
}
// Only parse an anchored category phrase. Never remove arbitrary city or
// stop words from a title. Quoted keywords keep their literal meaning.
function catalogIntent({keyword = "", city, categories}: SearchEventsRequest) {
  const normalized = foldCatalog(keyword);
  const prefix = /^(?:concerts?|hoa nhac|dem nhac|buoi hoa nhac|chuong trinh ca nhac)(?: |$)/.exec(normalized);
  if (!prefix || /^[“"]/.test(keyword) || (categories?.length && !categories.includes("concert"))) {
    return {concert:false, text:normalized};
  }
  let text = normalized.slice(prefix[0].length);
  if (city && text) {
    const aliases = cities(city);
    if (aliases.includes(text.replace(/^(?:in|at|tai|o) /,""))) {
      text = "";
    } else {
      // With a title, only strip an explicit lower-case location qualifier.
      // Preserve title-cased words (e.g. Lost In Hanoi) and quoted phrases.
      const suffix = / (?:in|at|tại|tai|ở|o) ([^"”]+)$/u.exec(keyword);
      if (suffix && aliases.includes(foldCatalog(suffix[1]))) {
        text = foldCatalog(keyword.slice(0,suffix.index)).slice(prefix[0].length);
      }
    }
  }
  return {concert:true, text};
}
type Candidate={id:string;starts_at:string|null;relevance?:number};
function decodeCursor(value:string|undefined):Candidate|null {
 if(value===undefined)return null;
 try{
  if(value.length>400||!/^[A-Za-z0-9_-]+$/.test(value))throw Error();
  const decoded: unknown = JSON.parse(Buffer.from(value,"base64url").toString("utf8"));
  if(!Array.isArray(decoded))throw Error();
  const [at,id,relevance,...rest]=decoded;
  if(relevance!==undefined && (!Number.isInteger(relevance)||relevance<0||relevance>4))throw Error();
  if(rest.length||typeof id!=="string"||!/^[a-zA-Z0-9_-]{1,128}$/.test(id)||!(at===null||typeof at==="string"&&new Date(at).toISOString()===at))throw Error();
  const candidate = {id,starts_at:at,relevance};
  if (encodeCursor(candidate)!==value) throw Error();
  return candidate;
 }catch{throw new InputError("Invalid catalog cursor.");}
}
const encodeCursor=(c:Candidate)=>Buffer.from(JSON.stringify([c.starts_at,c.id,...(c.relevance===undefined?[]:[c.relevance])])).toString("base64url");
const localMidnight=(value:string)=>new Date(value+"T00:00:00+07:00").toISOString();
export function catalogQueryParams(url:URL){
 const q=url.searchParams, allowed=new Set(["keyword","city","dateFrom","dateTo","categories","freeOnly","maxBudget","locale","limit","cursor",...relationKeys]);
 if([...q.keys()].some(k=>!allowed.has(k)||q.getAll(k).length!==1))throw new InputError("Invalid catalog query.");
 const raw:Record<string,unknown>={};
 for(const k of ["keyword","city","dateFrom","dateTo","locale"])if(q.has(k))raw[k]=q.get(k);
 if(q.has("categories"))raw.categories=q.get("categories")!.split(",");
 if(q.has("freeOnly")){if(!["true","false"].includes(q.get("freeOnly")!))throw new InputError("Invalid freeOnly.");raw.freeOnly=q.get("freeOnly")==="true";}
 if(q.has("maxBudget")){if(!/^\d{1,11}$/.test(q.get("maxBudget")!))throw new InputError("Invalid maxBudget.");raw.maxBudget=Number(q.get("maxBudget"));}
 const limit=q.has("limit")&&/^\d{1,2}$/.test(q.get("limit")!)?Number(q.get("limit")):q.has("limit")?0:12;
 if(limit<1||limit>20)throw new InputError("Invalid catalog limit.");
 const cursor = q.get("cursor") ?? undefined;
 decodeCursor(cursor); // Reject malformed input before the route resolves its database.
 const relations=relationParams(q);
 return {search:parseSearch(raw),limit,cursor,...(relations?{relations}:{})};
}
export async function queryCatalog(db:WorkspaceDb, search:SearchEventsRequest, now:string, opts:{limit?:number;cursor?:string;trust?:TrustPolicy;map?:MapFilter;relations?:RelationFilter;unpricedOnly?:boolean}={}):Promise<CatalogSearchResponse>{
 const limit=opts.limit??12;
 if(!Number.isInteger(limit)||limit<1||limit>20)throw new InputError("Invalid catalog limit.");
 const cursor=decodeCursor(opts.cursor), trust=opts.trust??manualCatalogTrust();
 const intent=interpret(search,now);
 search=intent.search;
 const pg=db.dialect==="postgres";
 const secondaryUrls=reviewedSecondaryScheduleUrls.filter(url=>isReviewedSecondaryScheduleUrl(url));
 const secondaryPredicate=secondaryUrls.length?" OR (p.source_type='secondary' AND p.url IN ("+secondaryUrls.map(()=>"?").join(",")+"))":"";
 const conditions=["e.official_url IS NOT NULL","EXISTS (SELECT 1 FROM workspace_evidence p WHERE p.event_id=e.id AND p.url=e.official_url AND p.claim='event_identity' AND (p.source_type IN ('official_organizer','authorized_seller')"+secondaryPredicate+") AND p.retrieved_at<=?)"];
 const params:SqlValue[]=[...secondaryUrls,now];
 const add=(predicate:string,...values:SqlValue[])=>{conditions.push(predicate);params.push(...values);};
 if(opts.relations){
  if(!relationsEnabled())throw new InputError("Catalog relations unavailable.");
  const {programId,venueId,artistId}=opts.relations;
  if(programId)add("EXISTS (SELECT 1 FROM workspace_public_sessions s WHERE s.event_id=e.id AND s.program_id=?)",programId);
  if(venueId)add("EXISTS (SELECT 1 FROM workspace_public_sessions s WHERE s.event_id=e.id AND s.venue_id=?)",venueId);
  if(artistId)add("EXISTS (SELECT 1 FROM workspace_public_session_artists a WHERE a.event_id=e.id AND a.artist_id=?)",artistId);
 }
 if(search.city){
  const {predicate,aliases}=catalogCityFilter(search.city);
  add(predicate,...aliases);
 }
 if(search.categories?.length)add("e.category IN ("+search.categories.map(()=>"?").join(",")+")",...search.categories);
 if(search.dateFrom)add("e.starts_at>=?",localMidnight(search.dateFrom));
 if(search.dateTo)add("e.starts_at<?",new Date(Date.parse(localMidnight(search.dateTo))+86400000).toISOString());
 const active=activeCatalogWindow(now);add(active.sql,...(active.params??[]));
 const {concert,text}=catalogIntent(search);
 if(concert)add("e.category='concert'");
 const words=[...new Set(text.split(" ").filter(Boolean))];
 if(intent.empty || (search.keyword&&((!words.length&&!concert)||words.length>12)))return {events:[],evidence:[],persistedEventIds:[],freshness:{checkedAt:null,stale:true},searchSource:"catalog",warnings:["CATALOG_EMPTY"],nextCursor:null};
 const eventText="workspace_catalog_fold(coalesce(e.title,'')||' '||coalesce(e.organizer,'')||' '||coalesce(e.venue,'')||' '||coalesce(e.city,''))";
 for(const word of words){
  if(pg)add("(to_tsvector('simple'::regconfig,"+eventText+") @@ to_tsquery('simple',?) OR e.id IN (SELECT m.event_id FROM workspace_concert_meta m WHERE to_tsvector('simple'::regconfig,workspace_catalog_fold(m.artist_names_json)) @@ to_tsquery('simple',?)))",word+":*",word+":*");
  else add("(instr(' '||"+eventText+",?)>0 OR EXISTS(SELECT 1 FROM workspace_concert_meta m WHERE m.event_id=e.id AND instr(' '||workspace_catalog_fold(m.artist_names_json),?)>0))"," "+word," "+word);
 }
 if(intent.standing)add("EXISTS(SELECT 1 FROM workspace_offers seat WHERE seat.event_id=e.id AND seat.seating_type='standing')");
 if(opts.unpricedOnly)add("e.starts_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workspace_offers o WHERE o.event_id=e.id AND (o.price_min IS NOT NULL OR o.price_max IS NOT NULL))");
 if(search.freeOnly||search.maxBudget!==undefined){
  const cap=search.freeOnly?0:Math.floor(search.maxBudget!);
  add("EXISTS(SELECT 1 FROM workspace_offers o WHERE o.event_id=e.id AND (o.currency='VND' OR o.price_max=0) AND o.price_max<=? AND o.checked_at>=? AND o.checked_at<=?"+(search.freeOnly?" AND o.price_min=0":"")+")",cap,new Date(Date.parse(now)-21600000).toISOString(),now);
 }
 // Rank before LIMIT. Include the rank in the keyset, with time and ID as stable ties.
 const ranked=!opts.map && words.length>0;
 const orderParams:SqlValue[]=[];
 let rank="";
 if(ranked){
  const title="workspace_catalog_fold(e.title)";
  rank=",CASE WHEN "+title+"=? THEN 4 WHEN "+title+" LIKE ? THEN 3 WHEN "+title+" LIKE ? THEN 2 "+
    "WHEN EXISTS(SELECT 1 FROM workspace_concert_meta rm WHERE rm.event_id=e.id AND workspace_catalog_fold(rm.artist_names_json) LIKE ?) THEN 1 ELSE 0 END AS relevance";
  orderParams.push(text,text+"%","%"+text+"%","%"+text+"%");
 }
 const pageParams:SqlValue[]=[];
 let seek="";
 if(cursor){
  if(!ranked && cursor.relevance!==undefined)throw new InputError("Unexpected rank cursor.");
  const after=cursor.starts_at===null?"starts_at IS NULL AND id>?":"starts_at IS NULL OR starts_at>? OR (starts_at=? AND id>?)";
  if(ranked && cursor.relevance!==undefined){
   seek=" WHERE relevance<? OR (relevance=? AND ("+after+"))";
   pageParams.push(cursor.relevance,cursor.relevance);
  }else seek=" WHERE "+after;
  if(cursor.starts_at!==null)pageParams.push(cursor.starts_at,cursor.starts_at);
  pageParams.push(cursor.id);
 }
 // Bounded candidate hydration; a page may be sparse after current trust/price checks.
 const markers=opts.map?await mapPage(db,opts.map,conditions.join(" AND "),params,now,limit):null;
 const points=new Map(markers?.map(row=>[row.id,row]));
 const candidates=markers??await rows<Candidate>(db,
   "SELECT * FROM (SELECT e.id,e.starts_at"+rank+" FROM workspace_events e WHERE "+conditions.join(" AND ")+
   ") ranked"+seek+" ORDER BY "+(ranked?"relevance DESC,":"")+"starts_at ASC NULLS LAST,id LIMIT ?",
   ...orderParams,...params,...pageParams,limit+1);
 const selected=candidates.slice(0,limit);
 const visible=(await getCatalogEvents(db,selected.map(r=>r.id),now)).flatMap(entry=>{
  // Re-evaluate current reviewed hosts rather than treating old authority as perpetual.
  const evidence=entry.evidence.filter(e=>authoritative(e.sourceType)&&trust.sourceType(e.url)===e.sourceType);
  const secondary=isReviewedSecondaryScheduleUrl(entry.officialUrl);
  if(!secondary&&!evidence.some(e=>e.url===entry.officialUrl&&e.claim==="event_identity"))return [];
  const event=publicCatalogEvent(entry,now,trust);
  if(!event.officialUrl&&!(secondary&&event.evidence.some(e=>e.sourceType==="secondary"&&e.claim==="event_identity"&&e.url===entry.officialUrl)))return [];
  event.offers=event.offers.map(o=>({...o,status:"UNKNOWN",bookingUrl:o.bookingUrl&&authoritative(trust.sourceType(o.bookingUrl))&&evidence.some(e=>e.url===o.bookingUrl&&o.evidenceIds.includes(e.id))?o.bookingUrl:null,explanation:"Catalog snapshot; current availability is not verified."}));
  if(search.accessibilityPreferences?.length&&(event.accessibility.status!=="verified"||!search.accessibilityPreferences.every(p=>foldCatalog(event.accessibility.details??"").includes(foldCatalog(p)))))return [];
  if(intent.standing){
   event.offers=standingOffers(event,search,now);
   if(!event.offers.length)return [];
  }
  if(search.freeOnly&&!event.offers.some(o=>withinBudget(event,o,0)))return [];
  if(search.maxBudget!==undefined&&!event.offers.some(o=>withinBudget(event,o,search.maxBudget!)))return [];
  if(opts.map){
    const point=points.get(entry.id);
    if(!point||point.city!==event.city||point.venue!==event.venue)return [];
    const location=publicPoint(point,!!opts.map.near);
    if(!location)return [];
    return [Object.assign(event,{location})];
  }
  return [event];
 });
 const events=await projectSessions(db,visible,opts.relations);
 const evidence=[...new Map(events.flatMap(e=>e.evidence).map(e=>[e.id,e])).values()];
 const checkedAt=evidence.map(e=>e.retrievedAt).sort().at(-1)??null;
 return {events,evidence,persistedEventIds:events.map(e=>e.id),freshness:{checkedAt,stale:true},searchSource:"catalog",warnings:[events.length?"CATALOG_SNAPSHOT":"CATALOG_EMPTY",...(search.accessibilityPreferences?.length?["CATALOG_ACCESSIBILITY_UNCONFIRMED"]:[])],nextCursor:candidates.length>limit?(markers?mapCursor(markers[limit-1]):encodeCursor(selected.at(-1)!)):null};
}

/** Interactive search only. GET pagination still returns exactly one keyset page.
 * Stop between reads rather than abandoning a running database operation. */
export async function firstVisibleCatalogPage(
  db: WorkspaceDb, search: SearchEventsRequest, now: string, trust: TrustPolicy,
  elapsedClock = () => performance.now(),
): Promise<CatalogSearchResponse> {
  const deadline = elapsedClock() + 1500;
  let cursor: string | undefined;
  for (let page = 1; ; page++) {
    const result = await queryCatalog(db, search, now, {trust, cursor});
    if (result.events.length || !result.nextCursor) return result;
    if (page >= 4 || elapsedClock() >= deadline) {
      return {...result, warnings: [
        ...result.warnings.filter(w => w !== "CATALOG_EMPTY"), "CATALOG_SCAN_INCOMPLETE",
      ]};
    }
    cursor = result.nextCursor;
  }
}
