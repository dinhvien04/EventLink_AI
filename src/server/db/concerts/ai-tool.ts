import { listConcerts } from "./catalog.ts";
import { parseEventToolArguments } from "../event-gateway.ts";
import { WorkspaceError, type WorkspaceDb } from "../client.ts";
export const concertCatalogTool={
 type:"function" as const,
 function:{name:"search_concert_catalog",description:"Search the existing automatically collected Vietnam concert catalog. Read-only. No live inventory check; use check_ticket_availability to refresh. Empty catalog does not prove no real concerts.",
 parameters:{type:"object",properties:{keyword:{type:"string",description:"Artist or concert title"},city:{type:"string"},from:{type:"string",description:"Vietnam date YYYY-MM-DD"},to:{type:"string",description:"Vietnam date YYYY-MM-DD"}},additionalProperties:false}}
};
export async function searchConcertCatalogTool(db:WorkspaceDb,input:unknown,now:string){
 const raw=parseEventToolArguments(input);
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new WorkspaceError("INVALID_INPUT","Invalid concert query.");
 const params=new URLSearchParams({limit:"10"});
 for(const [k,v] of Object.entries(raw)){
  if(!["keyword","city","from","to"].includes(k)||typeof v!=="string"||v.length>120)throw new WorkspaceError("INVALID_INPUT","Invalid concert query.");
  params.set(k,v);
 }
 const data=await listConcerts(db,new Request("https://internal.invalid/catalog?"+params.toString()),now);
 const events=data.items.map(x=>x.event);
 return {events,evidence:events.flatMap(e=>e.evidence).slice(0,60),persistedEventIds:events.map(e=>e.id),warnings:["CATALOG_SNAPSHOT_NOT_LIVE",...(data.lastSuccessfulSyncAt?[]:["CONCERT_SYNC_NOT_YET_COMPLETED"])],freshness:{checkedAt:data.lastSuccessfulSyncAt,stale:!data.lastSuccessfulSyncAt}};
}
