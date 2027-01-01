import { eventToolDefinitions } from "../events/tools.ts";
import { eventService,type EventService } from "../events/service.ts";
import { workspaceToolDefinitions,executeWorkspaceTool } from "./tools.ts";
import { createWorkspaceEventGateway,executePersistedEventTool } from "./event-gateway.ts";
import { type WorkspaceDb,WorkspaceError } from "./client.ts";
import { concertCatalogTool,searchConcertCatalogTool } from "./concerts/ai-tool.ts";
import { nowIso } from "./validation.ts";

/** Lead registers these definitions once, and routes each model function call
 * through the executor returned by createIntegratedToolRuntime. No AI key or
 * model invocation here; model/provider ownership remains with Lead.
 */
export const integratedToolDefinitions=[...eventToolDefinitions,...workspaceToolDefinitions,concertCatalogTool];
export function createIntegratedToolRuntime(context:{db:WorkspaceDb|null;ownerId?:string;signal?:AbortSignal;
 onCatalogFailure?:(error:unknown,started:number)=>void},service:EventService=eventService,clock=nowIso){
 const gateway=context.db?createWorkspaceEventGateway(context.db,service,clock,{onCatalogFailure:context.onCatalogFailure,assistant:true}):null;
 const trustedContext={db:context.db,ownerId:context.ownerId};
 let invocations=0;
 return {
  definitions:integratedToolDefinitions,
  /** Create one runtime per authorized assistant request, never per tool call. */
  async execute(name:string,input:unknown):Promise<unknown>{
   if(context.signal?.aborted)throw new WorkspaceError("TIMEOUT","Assistant request timed out.",504);
   if(!integratedToolDefinitions.some(d=>d.function.name===name))
    throw new WorkspaceError("TOOL_NOT_ALLOWED","Unknown tool.",403);
   if(++invocations>8)throw new WorkspaceError("RATE_LIMITED","Assistant tool-call budget exhausted.",429);
   if(name==="search_concert_catalog"){
    if(!context.db)throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Concert catalog unavailable.",503);
    return searchConcertCatalogTool(context.db,input,clock());
   }
   if(eventToolDefinitions.some(d=>d.function.name===name)){
    if(!gateway)throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Shared retrieval budget storage unavailable.",503);
    return executePersistedEventTool(name,input,gateway,context.signal);
   }
   return executeWorkspaceTool(name,input,{...trustedContext,now:clock()});
  }
 };
}
