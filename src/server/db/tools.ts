import { plannerTools,executePlannerTool } from "../planner/tools.ts";
import { impactTools,executeImpactTool } from "../impact/tools.ts";
import { watchTools,executeWatchTool } from "../watchlist/tools.ts";
import type { WorkspaceDb } from "./client.ts";
import { WorkspaceError } from "./client.ts";
import { array,bad,obj } from "./validation.ts";

/** Unified OpenAI-compatible definitions, matching B's eventToolDefinitions format.
 * Lead can unwrap .function for Workers AI models that require a flat schema. */
const allTools=[...plannerTools,...impactTools,...watchTools] as const;
export const workspaceToolDefinitions=allTools.map(f=>({type:"function" as const,function:f}));
type WorkspaceToolName=(typeof allTools)[number]["name"];
function allowed(input:unknown,keys:string[]){
 const o=obj(input,"tool arguments");
 if(Object.keys(o).some(key=>!keys.includes(key)))return bad("Unexpected tool argument.");
 return o;
}
function parseToolArgs(name:WorkspaceToolName,input:unknown){
 if(typeof input==="string"){
  if(input.length>16_384)return bad("Tool arguments exceed maximum size.");
  try{input=JSON.parse(input);}catch{return bad("Invalid tool argument JSON.");}
 }
 switch(name){
 case "plan_event_trip":case "calculate_budget":{
  const x=allowed(input,["eventId","offerId","budget","currency","travelMode","costs","travelMinutes","accessConstraints","locale"]);
  array(x.costs,"costs",16).forEach(cost=>allowed(cost,["label","amount","basis"]));
  return x;
 }
 case "compare_resource_impact":{
  const x=allowed(input,["planId","currency","baseline","comparison","basis"]);
  allowed(x.baseline,["label","cost","minutes"]);allowed(x.comparison,["label","cost","minutes"]);
  return x;
 }
 case "monitor_ticket_release":return allowed(input,["eventId","offerId"]);
 case "get_watchlist":return allowed(input,[]);
 }
}
/** The context is passed only by the trusted server orchestrator. No tool
 * can create/update personal measurements or activate a watch. */
export async function executeWorkspaceTool(name:string,input:unknown,context:{db?:WorkspaceDb|null;ownerId?:string;now?:string}={}):Promise<unknown>{
 if(!allTools.some(t=>t.name===name))return bad("Unknown workspace tool.");
 const tool=name as WorkspaceToolName;
 const args=parseToolArgs(tool,input);
 if(tool==="plan_event_trip"||tool==="calculate_budget")return executePlannerTool(tool,args,context.db??null,context.now);
 if(tool==="compare_resource_impact")return executeImpactTool(args);
 if(!context.db)throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Persistent workspace storage is not configured.",503);
 return executeWatchTool(tool,args,context.db,context.ownerId,context.now);
}
