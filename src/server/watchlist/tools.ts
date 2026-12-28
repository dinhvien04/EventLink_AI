import type { WorkspaceDb } from "../db/client.ts";
import { requireWatchableCatalogEvent } from "../db/catalog.ts";
import { id,obj } from "../db/validation.ts";
import { listWatches } from "./repository.ts";
export const watchTools=[
 {name:"monitor_ticket_release",description:"Propose monitoring of a catalog event. Requires a separate explicit user consent and POST /api/watchlist to create. Does not send notifications or save watches.",parameters:{
  type:"object",additionalProperties:false,properties:{eventId:{type:"string"},offerId:{type:"string"}},required:["eventId"]
 }},
 {name:"get_watchlist",description:"List the requesting session's watched events. The session owner is supplied by the trusted controller, never by model arguments.",parameters:{type:"object",additionalProperties:false,properties:{}}}
] as const;
export async function proposeTicketMonitor(db:WorkspaceDb,input:unknown,now?:string){
 const body=obj(input),eventId=id(body.eventId,"eventId"),offerId=body.offerId==null?null:id(body.offerId,"offerId");
 const event=await requireWatchableCatalogEvent(db,eventId,now);
 if(offerId&&!event.offers.some(o=>o.id===offerId))throw new Error("Offer does not belong to the event.");
 return {eventId,offerId,eventTitle:event.title,requiresConsent:true,created:false,notificationChannel:"in_app",
  suggestedAction:{type:"watch_event",label:"Confirm monitoring",eventId}};
}
/** ownerId must come from sessionFor() in the authenticated controller, not the model. */
export async function executeWatchTool(name:"monitor_ticket_release"|"get_watchlist",input:unknown,db:WorkspaceDb,ownerId?:string,now?:string){
 if(name==="monitor_ticket_release")return proposeTicketMonitor(db,input,now);
 if(name!=="get_watchlist"||!ownerId)throw new Error("Authorized session is required.");
 if(Object.keys(obj(input)).length)throw new Error("Unexpected watchlist arguments.");
 return {watches:await listWatches(db,ownerId,now)};
}
