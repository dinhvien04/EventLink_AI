import type { Event, SearchEventsRequest, SearchEventsResponse, VerifyTicketRequest, VerifyTicketResponse } from "../../contracts/eventlink.ts";
import { eventService, EventService, type TrustedCorroborationContext } from "../events/service.ts";
import { InputError,parseSearch,parseOfficial,parseRead,parseVerify,object } from "../events/validation.ts";
import { canonicalUrl } from "../search/url.ts";
import { RetrievalError } from "../search/types.ts";
import { authoritative,currentEvidence,fresh,getCatalogEvent,persistCatalogEvent } from "./catalog.ts";
import { one,WorkspaceError,type WorkspaceDb } from "./client.ts";
import { reserveQuota } from "./session.ts";
import { createSequentialSearchQuota, SEARCH_MONTHLY_CAP, SEARCH_DAILY_CAP } from "./search-quota.ts";
import { configuredTrust, type TrustPolicy } from "../events/extraction.ts";
import { catalogEnabled,firstVisibleCatalogPage } from "./catalog-search.ts";
import { isManualScheduleUrl, isReviewedSecondaryScheduleUrl, manualCatalogTrust } from "../events/manual-catalog-trust.ts";
import { nowIso } from "./validation.ts";

export interface PersistedDiscovery { persistedEventIds:string[]; warnings:string[] }
type SourceResult={events:Event[];evidence:SearchEventsResponse["evidence"];warnings:string[]};
type GatewayService=Pick<EventService,"searchEvents"|"findOfficialSource"|"verifyTicketAvailability"|"compareTickets"|"readWebpage"|"gate"|"usesCreditPriority">;
const denyQuota=()=>new WorkspaceError("QUOTA_EXCEEDED","Shared retrieval budget exhausted.",429);
/** Durable, conservative provider reservations. A search can consume up to
 * B's configured per-request search calls, including fallback. Legacy providers charge that
 * entire allowance before any call; no refunds on ambiguous failures.
 * All providers share the lower of the application's and B's limits.
 * B/Lead MUST use this boundary on every retrieval entrypoint for this cap
 * to be global, and still configure provider account-level spending limits.
 */
async function reserveDiscovery(db:WorkspaceDb,service:GatewayService,now:string){
 const {callsPerDay,callsPerMonth,perRequestSearchCalls}=service.gate.limits;
 if(!await reserveQuota(db,"retrieval:provider-day",Math.min(SEARCH_DAILY_CAP,callsPerDay),now,perRequestSearchCalls))throw denyQuota();
 if(!await reserveQuota(db,"retrieval:provider-month",Math.min(SEARCH_MONTHLY_CAP,callsPerMonth),now.slice(0,7)+"-01",perRequestSearchCalls))throw denyQuota();
}
async function reserveRead(db:WorkspaceDb,now:string,units=1){
 if(!await reserveQuota(db,"retrieval:source-operations",80,now,units))throw denyQuota();
}
/** Only called on actual normalized B service results, never model/browser-supplied Event JSON.
 * All 12 possible B results are considered; partial failures do not fabricate saved IDs.
 */
async function storeResult<T extends SourceResult>(db:WorkspaceDb,result:T,now:string):Promise<T & PersistedDiscovery>{
 const ids:string[]=[];const seen=new Set<string>();let incomplete=false;
 for(const event of result.events.slice(0,12)){
  if(!event || typeof event.id!=="string" || typeof event.title!=="string" ||
     !Array.isArray(event.offers) || !Array.isArray(event.evidence) ||
     event.evidence.some(e=>!e || typeof e.claim!=="string")){incomplete=true;continue;}
  if(seen.has(event.id))continue;
  // Listing-only discovery evidence is intentionally not a durable catalog
  // observation; never overwrite a verified event or spend catalog ingest on it.
  if(event.evidence.some(e=>e.claim==="discovery_listing"))continue;
  seen.add(event.id);
  try{await persistCatalogEvent(db,event,now);ids.push(event.id);}
  catch{incomplete=true;}
 }
 if(result.events.length>12)incomplete=true;
 return {...result,persistedEventIds:ids,warnings:[...new Set([...result.warnings,...(incomplete?["CATALOG_PERSISTENCE_INCOMPLETE"]:[])])]};
}
type Prepared={request:VerifyTicketRequest;relatedUrls:string[];context?:TrustedCorroborationContext};
/** Retrieve a durable official reference on cold starts. Model URLs cannot
 * override a known catalog identity. B still applies its own allowlist/SSRF.
 */
async function prepareVerification(db:WorkspaceDb,input:VerifyTicketRequest,now:string,trust:TrustPolicy):Promise<Prepared|null>{
 if(!input.eventId)return {request:input,relatedUrls:[]};
 const event=await getCatalogEvent(db,input.eventId,now);
 if(!event)return {request:input,relatedUrls:[]};
 if(input.offerId&&!event.offers.some(o=>o.id===input.offerId))throw new WorkspaceError("OFFER_NOT_FOUND","Offer is not in the catalog.",404);
 const primary=canonicalUrl(event.officialUrl??"");
 if(input.officialUrl&&primary&&canonicalUrl(input.officialUrl)!==primary)throw new WorkspaceError("INVALID_INPUT","Official URL does not match the persisted event.",400);
 // Display approval alone never authorizes a ticket read. Require the exact
 // reviewed identity and admin-controlled registry, never the operator ledger.
 if(primary && isManualScheduleUrl(primary)){
  const expected = isReviewedSecondaryScheduleUrl(primary) ? "secondary" : "official_organizer";
  const identityOnly = event.officialUrl===primary && !event.offers.length &&
    event.evidence.length>0 && event.evidence.every(e=>
      e.url===primary && e.claim==="event_identity" && e.sourceType===expected && e.retrievedAt<=now);
  if(identityOnly && await one(db,`SELECT 1 FROM workspace_concert_sources
    WHERE url=? AND kind='event' AND enabled=0 LIMIT 1`,primary))return null;
  throw new WorkspaceError("OFFICIAL_SOURCE_UNAVAILABLE","Schedule identity is not verified.",400);
 }
 if(primary&&(!authoritative(trust.sourceType(primary))||currentEvidence(event.evidence,trust).length!==event.evidence.filter(e=>authoritative(e.sourceType)).length))throw new WorkspaceError("OFFICIAL_SOURCE_UNAVAILABLE","Recorded source requires renewed review.",400);
 if(!primary||!event.evidence.some(e=>authoritative(e.sourceType)&&canonicalUrl(e.url)===primary))return {request:input,relatedUrls:[]};
 const relatedUrls=[...new Set(event.evidence.filter(e=>authoritative(e.sourceType)).map(e=>canonicalUrl(e.url)).filter((u):u is string=>!!u&&u!==primary))];
 return {request:{...input,officialUrl:primary},relatedUrls,context:{eventId:input.eventId,officialUrl:primary,offerId:input.offerId,relatedUrls}};
}
/** Defense in depth for B's durable corroboration context. Unless B's result
 * confirms every previously known related authorized source with a *fresh*
 * ticket_status observation, fail conservatively to UNKNOWN on a cold start.
 */
function conservativeVerification(result:VerifyTicketResponse,relatedUrls:string[],now:string):VerifyTicketResponse{
 if(!relatedUrls.length||result.status==="UNKNOWN")return result;
 const observed=new Set(result.evidence.filter(e=>authoritative(e.sourceType)&&e.claim==="ticket_status"&&fresh(e.retrievedAt,now,120_000)).map(e=>canonicalUrl(e.url)));
 if(relatedUrls.every(url=>observed.has(url)))return result;
 return {...result,status:"UNKNOWN",warnings:[...new Set([...result.warnings,"PERSISTED_CORROBORATION_NOT_REFRESHED"])],explanation:"Previously recorded official sources were not all refreshed; current availability is unknown."};
}
// Quota storage is an authorization boundary. A driver error is neither an
// empty catalog nor permission to try a different upstream.
async function quotaOperation<T>(op:()=>Promise<T>):Promise<T>{
 try{return await op();}
 catch(error){
  if(error instanceof WorkspaceError || error instanceof RetrievalError)throw error;
  throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Retrieval budget storage unavailable.",503);
 }
}
type LiveResult = SearchEventsResponse & PersistedDiscovery;
type PendingSearches = Map<string,Promise<LiveResult>>;
// Only share concurrent interactive work. Automatic discovery has its own
// quota lane and never enters here. Neither DB nor service is retained.
const pending = new WeakMap<WorkspaceDb,WeakMap<GatewayService,PendingSearches>>();

async function sharedLiveSearch(
  db: WorkspaceDb, service: GatewayService, key: string, signal: AbortSignal | undefined,
  run: () => Promise<LiveResult>,
): Promise<LiveResult> {
  if (signal?.aborted) throw new RetrievalError("TIMEOUT");
  let services = pending.get(db);
  if (!services) pending.set(db, services = new WeakMap());
  let searches = services.get(service);
  if (!searches) services.set(service, searches = new Map());
  let work = searches.get(key);
  if (!work) {
    work = run().finally(() => searches.delete(key));
    searches.set(key, work);
  }
  // A disconnected waiter must not abort the shared provider's own deadline.
  if (!signal) return work;
  let cancel: () => void;
  const aborted = new Promise<never>((_,reject)=>{
    cancel = () => reject(new RetrievalError("TIMEOUT"));
    signal.addEventListener("abort", cancel, {once:true});
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener("abort", cancel!);
  }
}

/** B/Lead entrypoint using the same selected database as planner/watch/impact.
 * No provider call proceeds if shared quota storage is unavailable.
 */
export function createWorkspaceEventGateway(db:WorkspaceDb,service:GatewayService=eventService,clock=nowIso,options:{catalogFirst?:boolean;catalogTrust?:TrustPolicy;assistant?:boolean;onCatalogFailure?:(error:unknown,started:number)=>void}={}){
 const trust=()=>options.catalogTrust??(service instanceof EventService?service.trustPolicy:configuredTrust());
 const durable=service.usesCreditPriority?createSequentialSearchQuota(db,service.gate.limits,clock):undefined;
 const priority:typeof durable=durable?{
  reserve:name=>quotaOperation(()=>durable.reserve(name)),
  exhausted:name=>quotaOperation(()=>durable.exhausted(name)),
  markExhausted:(name,period)=>quotaOperation(()=>durable.markExhausted(name,period)),
 }:undefined;
 return {
  async searchEvents(input:unknown,signal?:AbortSignal):Promise<LiveResult>{
   const args:SearchEventsRequest=parseSearch(input);
   const start=clock();
   const useCatalog=options.catalogFirst??catalogEnabled();
   if(signal?.aborted)throw new RetrievalError("TIMEOUT");
   let snapshot=null, catalogFailed=false;
   if(useCatalog){
    const started=performance.now();
    try{snapshot=await firstVisibleCatalogPage(db,args,start,manualCatalogTrust(process.env,trust()));}
    catch(error){
     // A bad query, a denied request or a disconnected caller cannot authorize a live lookup.
     if(signal?.aborted || error instanceof InputError || (error instanceof WorkspaceError && error.status<500))throw error;
     catalogFailed=true;
     options.onCatalogFailure?.(error,started);
    }
   }
   if(signal?.aborted)throw new RetrievalError("TIMEOUT");
   if(snapshot && (snapshot.events.length || snapshot.nextCursor))return {...snapshot,persistedEventIds:snapshot.persistedEventIds??[]};
   const fallback=(reasons:string[])=>({...snapshot!,persistedEventIds:snapshot!.persistedEventIds??[],
     warnings:[...new Set([...snapshot!.warnings,"CATALOG_PROVIDER_UNAVAILABLE",...reasons])]});
   try{
    const key = JSON.stringify([start.slice(0,10), args]);
    const result = await sharedLiveSearch(db, service, key, signal, async () => {
      await quotaOperation(async()=>{
        if(!priority)await reserveDiscovery(db,service,start);
        await reserveRead(db,start);
      });
      const live = await service.searchEvents(args,priority,options.assistant);
      return storeResult(db,{...live,searchSource:"live" as const},clock());
    });
    if(snapshot&&!result.events.length&&(result.warnings.includes("SEARCH_UNAVAILABLE")||result.warnings.includes("NO_SEARCH_PROVIDER_CONFIGURED")))return fallback(result.warnings);
    return catalogFailed?{...result,warnings:[...new Set([...result.warnings,"CATALOG_UNAVAILABLE"])]}:result;
   }catch(error){
    if(signal?.aborted)throw error;
    if(snapshot&&((error instanceof WorkspaceError&&error.status===429)||(error instanceof RetrievalError&&["RATE_LIMIT","QUOTA","READ_LIMIT","UNAVAILABLE","TIMEOUT","AUTHENTICATION","ACCESS_DENIED","INVALID_RESPONSE"].includes(error.code))))return fallback([error instanceof WorkspaceError ? "PROVIDER_QUOTA" : "PROVIDER_"+error.code]);
    throw error;
   }
  },
  async findOfficialSource(input:unknown){
   const args=parseOfficial(input);const start=clock();
   if(!priority)await reserveDiscovery(db,service,start);await reserveRead(db,start);
   return storeResult(db,await service.findOfficialSource(args,priority),clock());
  },
  async verifyTicketAvailability(input:unknown):Promise<VerifyTicketResponse>{
   const p=await prepareVerification(db,parseVerify(input),clock(),trust());
   if(!p)return {status:"UNKNOWN",checkedAt:null,evidence:[],warnings:["TICKET_VERIFICATION_UNAVAILABLE"]};
   await reserveRead(db,clock());
   try{return conservativeVerification(await service.verifyTicketAvailability(p.request,p.context),p.relatedUrls,clock());}
   catch(error){if(error instanceof RetrievalError&&(error.code==="RATE_LIMIT"||error.code==="QUOTA"))throw denyQuota();throw error;}
  },
  async compareTickets(input:VerifyTicketRequest[]){
   if(!Array.isArray(input)||input.length<2||input.length>3)throw new WorkspaceError("INVALID_INPUT","Compare two or three ticket references.");
   const prepared=await Promise.all(input.map(async args=>{
    const p=await prepareVerification(db,parseVerify(args),clock(),trust());
    if(!p)throw new WorkspaceError("OFFICIAL_SOURCE_UNAVAILABLE","Schedule has no ticket authority.",400);
    return p;
   }));
   await reserveRead(db,clock(),prepared.length);
   const result=await service.compareTickets(prepared.map(p=>p.request),prepared.map(p=>p.context));
   return {...result,tickets:result.tickets.map((t,i)=>{
    const verification=conservativeVerification(t.verification,prepared[i].relatedUrls,clock());
    return {...t,offer:t.offer?{...t.offer,status:verification.status,...(verification.status==="UNKNOWN"?{priceMin:null,priceMax:null,currency:null,bookingUrl:null,checkedAt:null}: {})}:null,verification};
   })};
  },
  async readWebpage(input:unknown){
   const args=parseRead(input);await reserveRead(db,clock());return service.readWebpage(args);
  },
 };
}
export function parseEventToolArguments(input:unknown):unknown{
 if(typeof input!=="string")return input;
 if(input.length>16000)throw new WorkspaceError("INVALID_INPUT","Tool arguments exceed maximum size.");
 try{return JSON.parse(input);}catch{throw new WorkspaceError("INVALID_INPUT","Invalid tool argument JSON.");}
}
export async function executePersistedEventTool(name:string,input:unknown,gateway:ReturnType<typeof createWorkspaceEventGateway>,signal?:AbortSignal):Promise<unknown>{
 const args=parseEventToolArguments(input);
 switch(name){
  case "search_events":return gateway.searchEvents(args,signal);
  case "find_official_source":return gateway.findOfficialSource(args);
  case "check_ticket_availability":return gateway.verifyTicketAvailability(args);
  case "read_webpage":return gateway.readWebpage(args);
  case "compare_tickets":{
   const x=object(args,["tickets"]);
   if(!Array.isArray(x.tickets)||x.tickets.length<2||x.tickets.length>3)throw new WorkspaceError("INVALID_INPUT","Compare two or three ticket references.");
   return gateway.compareTickets(x.tickets.map(parseVerify));
  }
  default:throw new WorkspaceError("INVALID_INPUT","Unknown event tool.");
 }
}
