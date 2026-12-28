import type { Event, SearchEventsRequest, SearchEventsResponse } from "../../contracts/eventlink.ts";
import { normalizeIdentity, vietnamCity } from "../events/extraction.ts";
import { publicCatalogEvent } from "../events/catalog-view.ts";
import { authoritative, getCatalogEvents } from "./catalog.ts";
import { sql, type SqlValue, type WorkspaceDb } from "./client.ts";

// Shared event catalog, never a second store. Public projection masks stale
// inventory and prices. The source proof, not a search-engine snippet, is required.
const localDay=(now:string)=>new Date(Date.parse(now)+7*3600000).toISOString().slice(0,10);
const dayStart=(day:string)=>new Date(day+"T00:00:00+07:00").toISOString();
const cityKey=(value:string)=>vietnamCity(value)??normalizeIdentity(value).replace(/^(thanh pho|tp) /,"").replace(/ city$/,"");
const categoryLabels:Record<string,string>={concert:"concert hoa nhac liveshow dem nhac",culture:"le hoi van hoa festival",exhibition:"trien lam hoi cho expo exhibition",sports:"the thao sports",education:"hoc thuat hoi thao workshop education conference",community:"cong dong community",career:"viec lam career",esports:"esports",other:"su kien event"};
const vn=(event:Event)=>/^(vn|viet nam|vietnam)$/.test(normalizeIdentity(event.country??""))||(!event.country&&!!vietnamCity(event.city??""));
const textFor=(e:Event)=>normalizeIdentity([e.title,e.organizer,e.venue,e.city,e.category,categoryLabels[e.category]??""].filter(Boolean).join(" "));
function matches(event:Event,args:SearchEventsRequest,now:string){
 if(!event.officialUrl||!event.startsAt||!event.evidence.some(e=>e.url===event.officialUrl&&authoritative(e.sourceType)&&e.claim==="event_identity"))return false;
 if((!args.city||vietnamCity(args.city))&&!vn(event))return false;
 if(args.city&&cityKey(event.city??"")!==cityKey(args.city))return false;
 const day=localDay(event.startsAt);
 if(day<(args.dateFrom??localDay(now))||(args.dateTo&&day>args.dateTo))return false;
 if(args.categories?.length&&!args.categories.includes(event.category as NonNullable<SearchEventsRequest["categories"]>[number]))return false;
 if(args.freeOnly&&!event.offers.some(o=>o.priceMin===0&&o.priceMax===0))return false;
 if(args.maxBudget!==undefined&&!event.offers.some(o=>o.priceMax!==null&&o.priceMax<=args.maxBudget!&&(o.currency==="VND"||o.priceMax===0)))return false;
 if(args.accessibilityPreferences?.length&&(event.accessibility.status!=="verified"||!args.accessibilityPreferences.every(p=>normalizeIdentity(event.accessibility.details??"").includes(normalizeIdentity(p)))))return false;
  const terms=normalizeIdentity(args.keyword??"").split(" ").filter(Boolean);
 return terms.every(term=>textFor(event).includes(term));
}
export async function searchCatalog(db:WorkspaceDb,args:SearchEventsRequest,now:string):Promise<(SearchEventsResponse&{persistedEventIds:string[]})|null>{
 // A bounded, parameterized candidate query; Neon accent-folds Vietnamese in
 // SQL for keyword prefilter. No wildcard syntax or raw request SQL.
 const predicates=["starts_at>=?","starts_at IS NOT NULL","official_url IS NOT NULL",
  "EXISTS(SELECT 1 FROM workspace_evidence proof WHERE proof.event_id=workspace_events.id AND proof.url=workspace_events.official_url AND proof.source_type IN ('official_organizer','authorized_seller') AND proof.claim='event_identity')"];
 const params:SqlValue[]=[dayStart(args.dateFrom??localDay(now))];
 if(args.dateTo){predicates.push("starts_at<?");params.push(new Date(Date.parse(dayStart(args.dateTo))+86400000).toISOString());}
 if(args.categories?.length){predicates.push("category IN ("+args.categories.map(()=>"?").join(",")+")");params.push(...args.categories);}
 // Narrow the bound without losing aliases or accent variants. Do not filter
 // first on the exact spelling of a user-supplied city.
 if(!args.city||vietnamCity(args.city)){predicates.push("(country IS NULL OR lower(country) IN ('vn','vietnam','viet nam','việt nam'))");}
 if(db.dialect==="postgres"){
  const accents="àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ";
  const plain=[...accents].map(c=>normalizeIdentity(c)).join("");
  const fold=(col:string)=>`translate(lower(coalesce(${col},'')), '${accents}', '${plain}')`;
 if(args.city){
   const target=cityKey(args.city);
   const aliases=target==="ha noi"?["ha noi","hanoi"]:target==="ho chi minh"?["ho chi minh","sai gon","saigon","hcm","hcmc"]:target==="da nang"?["da nang","danang"]:target==="hai phong"?["hai phong","haiphong"]:target==="da lat"?["da lat","dalat"]:[target];
   predicates.push("("+aliases.map(()=>fold("city")+" LIKE ?").join(" OR ")+")");
   params.push(...aliases.map(a=>"%"+a+"%"));
  }
  const terms=normalizeIdentity(args.keyword??"").split(" ").filter(Boolean).slice(0,12);
  // Category label matches are added by the final filter; avoid SQL exclusion
  // for terms that can be supplied by a category label rather than the title.
  const categoryTerms=new Set(Object.values(categoryLabels).join(" ").split(" "));
  for(const term of terms.filter(v=>!categoryTerms.has(v))){
   predicates.push(`(${fold("title")} || ' ' || ${fold("organizer")} || ' ' || ${fold("venue")} || ' ' || ${fold("city")}) LIKE ?`);
   params.push("%"+term+"%");
  }
 }
 const rows=await db.query<{id:string;updated_at:string}>(sql("SELECT id,updated_at FROM workspace_events WHERE "+predicates.join(" AND ")+" ORDER BY starts_at,id LIMIT 40",...params));
 const records=await getCatalogEvents(db,rows.rows.map(r=>r.id),now);
 const events=records.map(r=>publicCatalogEvent(r,now)).filter(e=>matches(e,args,now)).slice(0,12);
 if(!events.length)return null;
 const ids=new Set(events.map(e=>e.id)),timestamps=rows.rows.filter(r=>ids.has(r.id)).map(r=>r.updated_at).sort();
 const checkedAt=timestamps.at(-1)??null;
 return {events,evidence:[...new Map(events.flatMap(e=>e.evidence).map(e=>[e.id,e])).values()],persistedEventIds:events.map(e=>e.id),
  freshness:{checkedAt,stale:timestamps.some(at=>Date.parse(now)-Date.parse(at)>24*3600000)},warnings:["CATALOG_SNAPSHOT"]};
}
