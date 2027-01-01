import {activeCatalogWindow} from "../catalog-lifecycle.ts";
import {createHash} from "node:crypto";
import {rows,sql,type SqlValue,type WorkspaceDb} from "../client.ts";
import type {DiscoveryLease,DiscoveryObservation} from "../../auto-discovery/port.ts";

type Match={id:string;official_url:string|null;starts_at:string|null;ends_at:string|null;
  title:string;venue:string|null;city:string|null;updated_at:string};

/** Compare submitted facts with existing occurrences, never infer that a URL
 * identifies a single performance. Operator reconciles changes using the ledger. */
export async function stageReview(db:WorkspaceDb,job:DiscoveryLease,obs:DiscoveryObservation,
  where:string,identity:SqlValue[],now:string){
  const e=obs.event,url=e.officialUrl!;
  const grant=obs.permissions.find(p=>p.url===url)!;
  const matches=await rows<Match>(db,`SELECT id,official_url,starts_at,ends_at,title,venue,city,updated_at
    FROM workspace_events WHERE ${where} ORDER BY id LIMIT 2`,...identity);
  const prior=matches[0];
  const state=obs.scheduleState??null;
  const paused=state==="EventPostponed"||state==="EventCancelled";
  const conflict=obs.identityConflict || matches.length>1 || (prior && (prior.official_url!==url || prior.title!==e.title));
  if(!prior && paused)return null;
  if(!conflict && prior && prior.starts_at===e.startsAt && prior.ends_at===e.endsAt &&
     prior.venue===e.venue && prior.city===e.city){
    if(!state)return null;
    // A repeated schema.org EventScheduled on an unchanged active detail is
    // not a change. A paused show, however, still needs a reviewed resumption.
    if(state==="EventScheduled"){
      const window=activeCatalogWindow(now);
      const active=await rows(db,"SELECT e.id FROM workspace_events e WHERE e.id=? AND "+window.sql,prior.id,...(window.params??[]));
      if(active.length)return null;
    }
  }
  const reason=conflict?"CONFLICT":paused?"PAUSE":prior?"CHANGE":"NEW";
  const confidence=reason==="NEW" && e.venue && e.city && (!state || state==="EventScheduled") &&
    e.evidence.some(p=>p.url===url && p.claim==="event_identity" && p.sourceType==="official_organizer")
      ?"DIRECT":"REVIEW_REQUIRED";
  const facts=JSON.stringify({title:e.title,category:e.category,city:e.city,venue:e.venue,
    startsAt:e.startsAt,endsAt:e.endsAt,state,matchIds:matches.map(m=>m.id)});
  const revision=createHash("sha256").update(JSON.stringify([job.day,url,grant.permissionRef,
    matches.map(m=>m.updated_at),facts])).digest("hex");
  const expiresAt=new Date(Math.min(Date.parse(grant.expiresAt),Date.parse(now)+30*86400000)).toISOString();
  return sql(`INSERT INTO workspace_discovery_review
    (revision,local_day,task_key,reason,confidence,source_url,permission_ref,observed_at,expires_at,facts_json)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
    revision,job.day,job.key,reason,confidence,url,grant.permissionRef,obs.observedAt,expiresAt,facts);
}
