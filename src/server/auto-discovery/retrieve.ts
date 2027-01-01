import { refreshTarget,staleSources } from "./refresh.ts";
import { emptyMetrics } from "./port.ts";
import { isDiscoveryVisible } from "../../lib/event-lifecycle.ts";
import { configuredTrust, concertListingLinks, extractEvents, normalizeIdentity, trusted, vietnamCity, visibleText, type ExtractedEvent, type TrustPolicy } from "../events/extraction.ts";
import { dedupeEvents } from "../events/service.ts";
import { configuredLimits, LimitGate } from "../search/limits.ts";
import { configuredProviders } from "../search/providers.ts";
import { createPageReader, type PageReader } from "../search/reader.ts";
import { SearchService, type SequentialSearchQuota } from "../search/service.ts";
import { canonicalUrl } from "../search/url.ts";
import { RetrievalError, suspiciousText, type SearchProvider } from "../search/types.ts";
import { WorkspaceError, type WorkspaceDb } from "../db/client.ts";
import { createSequentialSearchQuota } from "../db/search-quota.ts";
import { reserveQuota } from "../db/session.ts";
import { discoveryPermissions } from "./permissions.ts";
import type { DiscoveryTask } from "./plan.ts";
import type { DiscoveryCompletion, DiscoveryObservation } from "./port.ts";

export const DISCOVERY_HTTP_CAP=6, DISCOVERY_DEADLINE_MS=15_000;
const horizon=(day:string)=>new Date(Date.parse(day+"T00:00:00Z")+120*86_400_000).toISOString().slice(0,10);
const vn=(event:ExtractedEvent["event"])=>event.country?
  /^(vn|viet nam|vietnam)$/.test(normalizeIdentity(event.country)):!!vietnamCity(event.city??"");
const future=(item:ExtractedEvent,task:DiscoveryTask)=>!!item.localDate&&item.localDate>=task.day&&item.localDate<=horizon(task.day);
// Operator-verified allocation after external usage, not a self-reported balance
// from search results. A lower allocation never unlocks the secondary provider.
export function verifiedAllocation(raw:string|undefined,provider:"tavily"|"exa",at:string):number{
  try{
    const grant=JSON.parse(raw??"null");
    const checked=grant?.checkedAt;
    const value=grant?.[provider];
    if(typeof checked==="string"&&new Date(checked).toISOString()===checked&&checked<=at&&
       checked.slice(0,7)===at.slice(0,7)&&Number.isSafeInteger(value)&&value>0)return value;
  }catch{/* no current account review */}
  return 0;
}
export interface AutoRetriever {
  ready():boolean;
  retrieve(task:DiscoveryTask):Promise<DiscoveryCompletion>;
}
export function createAutoRetriever(db:WorkspaceDb, env:Record<string,string|undefined>, clock:()=>string,
  deps:{providers?:SearchProvider[];reader?:PageReader;trust?:TrustPolicy}={}):AutoRetriever{
  const trust=deps.trust??configuredTrust(env),permissions=discoveryPermissions(env,trust);
  const until=()=>new Date(Date.parse(clock())+DISCOVERY_DEADLINE_MS).toISOString();
  const allocation=deps.providers?undefined:(name:"tavily"|"exa",at:string)=>
    verifiedAllocation(env.EVENTLINK_AUTO_DISCOVERY_ACCOUNT_LIMITS,name,at);
  const providers=(deps.providers??configuredProviders(env)).filter((p):p is SearchProvider & {name:"tavily"|"exa"}=>
    (p.name==="tavily"||p.name==="exa")&&!!permissions.provider(p.name,until())&&(!allocation||allocation(p.name,clock())>0));
  const gate=new LimitGate({...configuredLimits(env),perDiscoveryReads:DISCOVERY_HTTP_CAP,perRequestSearchCalls:2,requestTimeoutMs:DISCOVERY_DEADLINE_MS});
  const reader=deps.reader??createPageReader();
  const search=new SearchService(providers,gate);
  const ready=()=>permissions.ready(until())&&providers.some(p=>permissions.provider(p.name,until()));
  const durable=createSequentialSearchQuota(db,gate.limits,clock,"automatic",allocation);
  const quota:SequentialSearchQuota={
    exhausted:name=>durable.exhausted(name),
    markExhausted:(name,period)=>durable.markExhausted(name,period),
    async reserve(name){
      if(!permissions.provider(name,until()))throw new WorkspaceError("PROVIDER_PERMISSION_MISSING","Scheduled provider permission unavailable.",403);
      return durable.reserve(name);
    },
  };
  // The cron constructs a fresh retriever per invocation. Share only a
  // planning snapshot, never permission to read: inspect rechecks every URL.
  let refresh: Promise<string[]> | undefined;
  const worker:AutoRetriever = {
    ready,
    async retrieve(task){
      if(!ready())throw new WorkspaceError("DISCOVERY_PERMISSION_MISSING","Scheduled discovery permission unavailable.",403);
      // Conservatively reserve the full bounded source batch from the shared
      // daily HTTP/source-operations pool, before any network side effect.
      if(!await reserveQuota(db,"retrieval:source-operations",80,clock(),DISCOVERY_HTTP_CAP))
        throw new WorkspaceError("QUOTA_EXCEEDED","Shared source operation budget exhausted.",429);
      const budget=gate.start(true), items:ExtractedEvent[]=[], urls=new Set<string>(), detailQueue=new Set<string>();
      const warnings:string[]=[];
      const metrics=emptyMetrics();
      async function inspect(url:string, follow:boolean):Promise<boolean>{
        const canonical=canonicalUrl(url);
        if(!canonical||urls.has(canonical)||!permissions.source(canonical,until()))return false;
        urls.add(canonical);
        metrics.failedReads++;
        const page=await reader(canonical,budget,canonical);
        if(budget.signal.aborted)throw new RetrievalError("TIMEOUT");
        if(canonicalUrl(page.url)!==canonical||!permissions.source(canonical,clock()))throw new RetrievalError("BLOCKED_SOURCE");
        metrics.failedReads--;metrics.reads++;
        const diagnostics=new Set<string>();
        const extracted=extractEvents(page,trust,Date.parse(clock()),true,diagnostics,true);
        const direct=extracted.filter(x=>{
          if(!vn(x.event)){metrics.outsideRegion++;return false;}
          if(!future(x,task)||!isDiscoveryVisible(x.event,Date.parse(clock()))){metrics.outsideWindow++;return false;}
          const proven=x.event.officialUrl===canonical&&
          trusted(trust.sourceType(canonical))&&!x.warnings.includes("STALE_SOURCE")&&
          !x.concertDetails?.detailDeclared&&!x.event.evidence.some(e=>e.claim==="published_event_link")&&
          (!diagnostics.has("STRUCTURED_LIST_CONTAINER")||x.concertDetails?.selfDeclared===true)&&
          x.event.evidence.some(e=>e.claim==="event_identity"&&e.url===canonical&&trusted(e.sourceType));
          if(!proven)metrics.insufficientProof++;
          return proven;
        });
        metrics.extracted+=extracted.length;
        metrics.rejected+=extracted.length-direct.length;
        metrics.missingPrice+=direct.filter(x=>x.event.category==="concert"&&!x.event.offers.some(o=>o.priceMin!==null&&o.priceMax!==null&&o.currency==="VND")).length;
        items.push(...direct);
        // A listing is not proof. Queue only same-origin, already granted
        // detail URLs; no crawl of arbitrary page links or external domains.
        const visible=visibleText(page);
        if(follow&&!direct.length&&!diagnostics.has("MALFORMED_STRUCTURED_DATA")&&!suspiciousText(visible)&&
            !/\b(?:verify you are human|captcha challenge|access denied|sign in to continue)\b/i.test(visible)){
          const links=concertListingLinks(page);
          for(const link of links.urls){
            if(detailQueue.size>=2)break;
            if(new URL(link).origin===new URL(canonical).origin&&permissions.source(link,until()))detailQueue.add(link);
          }
        }
        return direct.length>0;
      }
      if(env.EVENTLINK_DISCOVERY_RECHECK_ENABLED==="1"){
        refresh??=staleSources(db,clock(),until(),permissions);
        const target=refreshTarget(task,await refresh);
        if(target&&!budget.signal.aborted&&permissions.source(target,until())){
          metrics.rechecked++;
          try{await inspect(target,false);}
          catch(e){warnings.push("SOURCE_"+(e instanceof RetrievalError?e.code:"UNAVAILABLE"));}
        }
      }
      const result=await search.search(task.query,budget,hit=>inspect(hit.url,true),3,quota,2);
      warnings.push(...result.warnings);
      for(const url of detailQueue){
        if(budget.signal.aborted||!budget.remainingReads||items.length>=6)break;
        try{await inspect(url,false);}catch(e){warnings.push("SOURCE_"+(e instanceof RetrievalError?e.code:"UNAVAILABLE"));}
      }
      if(budget.signal.aborted)warnings.push("REQUEST_TIMEOUT");
      // Recheck ALL evidence grants at handoff; strip ticket state and claims.
      // An automatic search cannot produce a notice snapshot or a sale transition.
      const collisions=new Set<string>();
      for(const a of items)for(const b of items){
        if(a.sourceUrl===b.sourceUrl&&a.event.id===b.event.id&&a.concertDetails?.occurrenceCandidate&&b.concertDetails?.occurrenceCandidate&&
          a.concertDetails.occurrenceCandidate!==b.concertDetails.occurrenceCandidate)collisions.add(a.event.id);
      }
      const urlIds=new Map<string,Set<string>>();
      for(const item of items){
        const url=item.event.officialUrl;
        if(!url)continue;
        if(!urlIds.has(url))urlIds.set(url,new Set());
        urlIds.get(url)!.add(item.event.id);
      }
      for(const item of items)if(item.event.officialUrl&&(urlIds.get(item.event.officialUrl)?.size??0)>1)collisions.add(item.event.id);
      if(collisions.size)warnings.push("CONCERT_IDENTITY_CONFLICT");
      // Preserve conflicts in review. Never merge evidence across ambiguous identities.
      const distinct=dedupeEvents(items.filter(x=>!collisions.has(x.event.id)));
      metrics.conflicts=items.filter(x=>collisions.has(x.event.id)).length;
      metrics.duplicates=items.length-metrics.conflicts-distinct.length;
      metrics.truncated+=Math.max(0,distinct.length+metrics.conflicts-12);
      const normalized=[...distinct,
        ...items.filter(x=>collisions.has(x.event.id))].slice(0,12);
      const observations:DiscoveryObservation[]=[];
      for(const item of normalized){
        if(item.scheduleState==="conflict"){metrics.invalidState++;warnings.push("CONFLICTING_EVENT_LIFECYCLE");continue;}
        const event=item.event;
        const evidence=event.evidence.filter(e=>["event_identity","location","organizer","official_source","artist_names","accessibility"].includes(e.claim));
        const urls=[...new Set(evidence.map(e=>e.url))];
        const grants=urls.map(url=>({url,grant:permissions.source(url,clock())}));
        if(grants.some(g=>!g.grant)||!item.localDate||!event.officialUrl){metrics.missingGrant++;continue;}
        const observedAt=evidence.map(e=>e.retrievedAt).sort().at(-1);
        if(!observedAt||!Number.isFinite(Date.parse(observedAt))||Date.parse(clock())-Date.parse(observedAt)>120_000||Date.parse(observedAt)>Date.parse(clock())+5000){metrics.invalidObservation++;continue;}
        const evidenceIds=new Set(evidence.map(e=>e.id));
        observations.push({identityConflict:collisions.has(event.id),scheduleState:item.scheduleState,event:{...event,evidence,offers:[],registrationConditions:null,
          accessibility:event.accessibility.evidenceIds.every(id=>evidenceIds.has(id))?event.accessibility:{status:"unknown",details:null,evidenceIds:[]}},
          localDate:item.localDate,observedAt,artistNames:item.concertDetails?.artistNames??[],
          permissions:grants.map(({url,grant})=>({url,permissionRef:grant!.permissionRef,expiresAt:grant!.expiresAt}))});
      }
      if(!metrics.reads&&result.hits.length)warnings.push("NO_APPROVED_SOURCE_READ");
      if(observations.length){
        for(let i=warnings.length-1;i>=0;i--)if(warnings[i]==="NO_VERIFIABLE_EVENT_FOUND")warnings.splice(i,1);
      }
      const partial=warnings.some(w=>w==="SEARCH_UNAVAILABLE"||w==="REQUEST_TIMEOUT"||w==="NO_SEARCH_PROVIDER_CONFIGURED"||w==="TAVILY_PRIMARY_NOT_EXHAUSTED"||/^SOURCE_(?:TIMEOUT|UNAVAILABLE|READ_LIMIT|RATE_LIMIT)$/.test(w));
      return {metrics,observations,warnings:[...new Set(warnings)].slice(0,20),partial,...(result.retryAfterMs!==undefined?{retryAfterMs:result.retryAfterMs}:{})};
    },
  };
  // Only concurrent calls on this grant/clock-bound retriever share a reservation.
  // Completed queries re-check permissions and use the normal search hit TTL.
  const inFlight = new Map<string,Promise<DiscoveryCompletion>>();
  return {
    ready,
    retrieve(task) {
      const key = JSON.stringify([task.day,task.key,task.expiresAt,task.query]);
      const current = inFlight.get(key);
      if (current && ready()) return current;
      const work = worker.retrieve(task).finally(()=>{
        if (inFlight.get(key)===work) inFlight.delete(key);
      });
      inFlight.set(key,work);
      return work;
    },
  };
}
