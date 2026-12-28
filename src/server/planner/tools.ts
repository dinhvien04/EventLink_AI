import type { WorkspaceDb } from "../db/client.ts";
import { planEventTrip } from "./index.ts";
const nullableNumber={anyOf:[{type:"number",minimum:0},{type:"null"}]};
const plannerParameters={
 type:"object",additionalProperties:false,
 properties:{
  eventId:{type:"string"},offerId:{type:"string"},budget:nullableNumber,currency:{type:"string",pattern:"^[A-Z]{3}$"},
  travelMode:{type:"string",enum:["walking","bicycle","public_transport","motorbike","car","other"]},
  costs:{type:"array",maxItems:16,items:{type:"object",additionalProperties:false,
   properties:{label:{type:"string"},amount:nullableNumber,basis:{type:"string",enum:["user_recorded","estimated","unknown"]}},
   required:["label","amount","basis"]}},travelMinutes:{anyOf:[{type:"integer",minimum:0},{type:"null"}]},
  accessConstraints:{type:"array",maxItems:10,items:{type:"string"}},locale:{type:"string",enum:["vi","en"]}
 },required:["budget","currency","travelMode","costs","travelMinutes"]
};
export const plannerTools=[
 {name:"plan_event_trip",description:"Calculate an itemized attendance plan from explicit user-provided amounts/time and optionally trusted event catalog prices. Do not invent fares, routes, costs or travel time. Use null for unknown inputs.",parameters:plannerParameters},
 {name:"calculate_budget",description:"Calculate an attendance budget using the same input contract. Returns partial totals and unknowns rather than assuming zero.",parameters:plannerParameters}
] as const;
export async function executePlannerTool(name:"plan_event_trip"|"calculate_budget",input:unknown,db:WorkspaceDb|null=null,now?:string){
 if(name!=="plan_event_trip"&&name!=="calculate_budget")throw new Error("Unknown planner tool.");
 return planEventTrip(input,db,now);
}
