import type {CatalogSession, Event} from "../../contracts/eventlink.ts";
import {InputError} from "../events/validation.ts";
import {rows, type WorkspaceDb} from "./client.ts";

export const relationsEnabled=()=>process.env.EVENTLINK_CATALOG_RELATIONS_ENABLED==="1";
export type RelationFilter={programId?:string;venueId?:string;artistId?:string};
export const relationKeys=["programId","venueId","artistId"] as const;

export function relationParams(q:URLSearchParams):RelationFilter|undefined {
  const filter:RelationFilter={};
  for(const key of relationKeys){
    if(!q.has(key))continue;
    const value=q.get(key)!;
    if(!relationsEnabled()||!/^[a-zA-Z0-9_-]{1,160}$/.test(value))throw new InputError("Invalid catalog relation.");
    filter[key]=value;
  }
  return Object.keys(filter).length?filter:undefined;
}

type Link={
  event_id:string;program_id:string;venue_id:string|null;
  artist_id:string|null;name:string|null;evidence_id:string|null;
};

// Resolve at most one page in one query. A stored link is not an entitlement
// to display a performer. Check the already redacted, current public evidence.
export async function projectSessions(db:WorkspaceDb,events:Event[],filter?:RelationFilter){
  if(!events.length||!relationsEnabled())return events;
  const ids=events.map(e=>e.id);
  const links=await rows<Link>(db,`SELECT s.event_id,s.program_id,s.venue_id,a.artist_id,a.name,a.evidence_id
    FROM workspace_public_sessions s LEFT JOIN workspace_public_session_artists a ON a.event_id=s.event_id
    WHERE s.event_id IN (${ids.map(()=>"?").join(",")}) ORDER BY s.event_id,a.position`,...ids);
  const groups=Map.groupBy(links,row=>row.event_id);
  return events.filter(event=>{
    const group=groups.get(event.id);
    if(!group)return !filter;
    const {program_id:programId,venue_id:venueId}=group[0];
    const artists=group.flatMap(row=>{
      if(!row.artist_id||!row.name)return [];
      const evidence=event.evidence.find(e=>e.id===row.evidence_id&&e.claim==="artist_names");
      const names=/^(?:performer\.name|_embedded\.attractions\.name)=(.+)$/u.exec(evidence?.excerpt??"")?.[1];
      return names?.split("; ").includes(row.name)?[{id:row.artist_id,name:row.name}]:[];
    });
    if((filter?.programId&&filter.programId!==programId)||(filter?.venueId&&filter.venueId!==venueId)||
       (filter?.artistId&&!artists.some(a=>a.id===filter.artistId)))return false;
    const session:CatalogSession={id:event.id,programId,venueId,artists};
    Object.assign(event,{session});
    return true;
  });
}
