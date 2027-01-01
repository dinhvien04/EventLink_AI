import type { AssistantRequest, AssistantResponse, Event, SearchEventsRequest } from "../../../contracts/eventlink.ts";
import { createIntegratedToolRuntime, integratedToolDefinitions } from "../../db/integration.ts";
import { WorkspaceError, type WorkspaceDb } from "../../db/client.ts";
import type { EventService } from "../../events/service.ts";
import { parseSearch } from "../../events/validation.ts";
import { isRecord } from "../../search/types.ts";
import { isDiscoveryVisible } from "../../../lib/event-lifecycle.ts";
import { definedFields, matchingEvent } from "../constraints.ts";
import { withinDeadline } from "../deadline.ts";
import { classify, diagnostics, emptyReason, type Reason } from "./diagnostics.ts";

const names = new Set<string>(integratedToolDefinitions.map(t=>t.function.name));
const log = diagnostics(names);
type Result = {events:Event[];evidence:Event["evidence"];warnings:string[];persistedEventIds:string[]};

function project(raw:unknown,query:SearchEventsRequest,now:number):Result {
  if (!isRecord(raw) || !Array.isArray(raw.events)) throw new WorkspaceError("TOOL_UNAVAILABLE","Invalid search result.",503);
  const events:Event[]=[];
  let invalid=false;
  for(const row of raw.events){
    try {
      if (!row || typeof row.id!=="string" || typeof row.title!=="string" ||
          !Array.isArray(row.offers) || !Array.isArray(row.evidence)) { invalid=true;continue; }
      if(!isDiscoveryVisible(row,now))continue;
      const match=matchingEvent(row,query);
      if(match) events.push(match);
    } catch { invalid=true; }
  }
  const warnings:string[]=Array.isArray(raw.warnings)?raw.warnings.filter(w=>typeof w==="string"):[];
  if(invalid)warnings.push("TOOL_UNAVAILABLE");
  if(!events.length && raw.events.length && !warnings.includes("NO_VERIFIABLE_EVENT_FOUND"))
    warnings.push("NO_VERIFIABLE_EVENT_FOUND");
  const persisted = new Set(Array.isArray(raw.persistedEventIds)?raw.persistedEventIds:[]);
  return {events,warnings,persistedEventIds:events.filter(e=>persisted.has(e.id)).map(e=>e.id),
    evidence:events.flatMap(e=>e.evidence)};
}

/** One request only. No tool arguments, model messages or exception strings in diagnostics. */
export function reliableRuntime(db:WorkspaceDb,ownerId:string,input:AssistantRequest,signal:AbortSignal,
  service?:EventService,clock=()=>new Date().toISOString()) {
  const base=createIntegratedToolRuntime({db,ownerId,signal,onCatalogFailure(error,started){
    log("search_events",classify(error,"CATALOG_UNAVAILABLE"),started,true);
  }},service,clock);
  const memo=new Map<string,Promise<unknown>>();
  let logged:Reason|undefined;
  const run=(name:string,args:unknown)=>{
    // parseSearch gives equivalent object queries a stable order. Cache failures
    // too, so a follow-up cannot retry a timed-out or exhausted lookup.
    const key=JSON.stringify([name,args]);
    let work=memo.get(key);
    if(!work){
      work=withinDeadline(signal,()=>base.execute(name,args));
      memo.set(key,work);
    }
    return work;
  };
  async function search(query:SearchEventsRequest) {
    const start=performance.now();
    const normalized=parseSearch(query);
    let value:Result;
    try {
      value=project(await run("search_events",normalized),normalized,Date.parse(clock()));
    } catch(error) {
      const reason=classify(error);
      if (signal.aborted || !["PROVIDER_UNAVAILABLE","RATE_LIMITED","TIMEOUT","DATABASE_UNAVAILABLE"].includes(reason)) throw error;
      log("search_events",reason,start);
      return {events:[],evidence:[],persistedEventIds:[],warnings:[reason,"SEARCH_UNAVAILABLE"]};
    }
    if(value.warnings.includes("TOOL_UNAVAILABLE"))log("search_events","TOOL_UNAVAILABLE",start);
    if(!value.events.length) {
      const reason=emptyReason(value.warnings);
      log("search_events",reason,start);
      if(!value.warnings.includes(reason)) value.warnings.push(reason);
    }
    return value;
  }
  async function execute(name:string,args:unknown) {
    const start=performance.now();
    let active={name,start};
    try {
      if(name==="search_events") return await search(parseSearch(args));
      if(name!=="search_concert_catalog") return await run(name,args);
      if(!isRecord(args)) throw new WorkspaceError("INVALID_INPUT","Expected concert query.");
      // The catalog tool has no price or accessibility parameters. Apply all
      // user constraints before deciding whether the snapshot actually matched.
      const query=parseSearch({city:args.city,keyword:args.keyword,dateFrom:args.from,dateTo:args.to,
        ...definedFields(input.constraints??{}),categories:["concert"],locale:input.locale??"vi"});
      let missed:Reason="EMPTY_RESULT";
      try {
        const catalog=project(await run(name,args),query,Date.parse(clock()));
        if(catalog.events.length)return catalog;
        if(catalog.warnings.includes("TOOL_UNAVAILABLE"))missed="CATALOG_UNAVAILABLE";
      } catch(error) {
        missed=classify(error,"CATALOG_UNAVAILABLE");
        if(signal.aborted || !["CATALOG_UNAVAILABLE","DATABASE_UNAVAILABLE","TIMEOUT"].includes(missed)) throw error;
      }
      log(name,missed,start,true);
      active={name:"search_events",start:performance.now()};
      const next=await search(query);
      return {...next,warnings:[...next.warnings,missed==="EMPTY_RESULT"?"CONCERT_CATALOG_EMPTY":missed]};
    } catch(error) {
      const reason=classify(error,active.name==="search_concert_catalog"?"CATALOG_UNAVAILABLE":"TOOL_UNAVAILABLE");
      log(active.name,reason,active.start);
      logged=reason;
      throw error;
    }
  }
  // The assistant validates JSON and calculator inputs before execute(). Its
  // ordered trace is authoritative for failures occurring outside the runtime.
  const failures:{reason:Reason;reported:boolean}[]=[];
  function failed(error:unknown) {
    failures.push({reason:logged??classify(error),reported:!!logged});
    logged=undefined;
  }
  function finish(out:AssistantResponse){
    for(const trace of out.toolTrace){
      if(trace.status==="completed")continue;
      const failure=trace.status==="failed"?failures.shift():undefined;
      const reason=failure?.reason??(signal.aborted?"TIMEOUT":names.has(trace.name)?"RATE_LIMITED":"TOOL_NOT_ALLOWED");
      if(!failure?.reported)log(trace.name,reason,performance.now());
      trace.detail=reason;
      if(!out.warnings.includes(reason))out.warnings.push(reason);
    }
    if(out.toolTrace.length && !out.toolTrace.some(t=>t.status==="completed")){
      const vi=input.locale!=="en";
      const reason=out.toolTrace[0].detail;
      if(reason==="INVALID_ARGUMENTS") out.answer=vi
        ? "Mình chưa xác định được đủ thông tin để tra cứu. Bạn có thể nói rõ tên sự kiện, thành phố hoặc ngày muốn đi không?"
        : "I couldn't validate the lookup details. Could you specify the event, city or date?";
      if(reason==="TOOL_NOT_ALLOWED") out.answer=vi
        ? "Mình không thể thực hiện thao tác này. Bạn có thể yêu cầu tìm sự kiện hoặc kiểm tra nguồn vé."
        : "I can't perform that action. You can ask me to find events or check ticket sources.";
      if(reason==="RATE_LIMITED" || reason==="TIMEOUT") out.answer=vi
        ? "Đã chạm giới hạn tra cứu hoặc hết thời gian chờ. Bạn hãy thử lại sau."
        : "The lookup reached its limit or timed out. Please try again later.";
    }
    return out;
  }
  return {definitions:base.definitions,execute,failed,finish,search};
}
