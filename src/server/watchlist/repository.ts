import { one, rows, sql, WorkspaceError } from "../db/client.ts";
import type { WorkspaceDb } from "../db/client.ts";
import type { Evidence, WatchRecord, TicketStatus } from "../../contracts/eventlink.ts";
import { requireWatchableCatalogEvent, currentEvidence, fresh } from "../db/catalog.ts";
import { bad,bool,consent,id,nowIso,obj } from "../db/validation.ts";

type WatchRow={id:string;event_id:string;offer_key:string;title:string;enabled:number;notify_status:number;notify_release:number;
 status:TicketStatus;last_known_status:TicketStatus|null;checked_at:string|null;last_attempt_at:string|null;next_check_at:string;release_at:string|null;
 observation_json:string|null;last_error:string|null;created_at:string;updated_at:string;changes_json:string};
function watchSelect(db:WorkspaceDb){
 const aggregate=db.dialect==="postgres"?"COALESCE(json_agg(message ORDER BY observed_at DESC,id)::text,'[]')":"json_group_array(message)";
 return `SELECT w.id,t.event_id,t.offer_key,e.title,w.enabled,w.notify_status,w.notify_release,t.status,t.last_known_status,
 t.checked_at,t.last_attempt_at,t.next_check_at,t.release_at,t.observation_json,t.last_error,w.created_at,w.updated_at,
 (SELECT ${aggregate} FROM (SELECT c.observed_at,c.id,c.kind || ' : ' || COALESCE(c.old_value,'unknown') || ' → ' || c.new_value AS message FROM workspace_watch_changes c WHERE c.target_id=t.id AND c.observed_at>=w.created_at ORDER BY c.observed_at DESC,c.id LIMIT 10) AS recent_changes) AS changes_json
 FROM workspace_watches w JOIN workspace_watch_targets t ON t.id=w.target_id JOIN workspace_events e ON e.id=t.event_id`;
}
function toWatch(r:WatchRow,now:string):WatchRecord & {offerId:string|null;notifyStatus:boolean;notifyRelease:boolean;lastKnownStatus:TicketStatus|null;lastAttemptAt:string|null;releaseAt:string|null;lastAnnouncedReleaseAt:string|null;lastError:string|null;createdAt:string;updatedAt:string;notificationChannel:"in_app"}{
 const observation=r.observation_json?JSON.parse(r.observation_json) as {evidence:Evidence[];releaseAt:string|null}:null;
 const raw=observation?.evidence??[],evidence=currentEvidence(raw);
 const revoked=raw.length!==evidence.length;
 return {id:r.id,eventId:r.event_id,offerId:r.offer_key||null,eventTitle:r.title,enabled:r.enabled===1,
 notifyStatus:r.notify_status===1,notifyRelease:r.notify_release===1,
 status:!revoked&&fresh(r.checked_at,now,2*60_000)?r.status:"UNKNOWN",lastKnownStatus:revoked?null:r.last_known_status,
 lastCheckedAt:r.checked_at,lastAttemptAt:r.last_attempt_at,nextCheckAt:r.enabled?r.next_check_at:null,releaseAt:!revoked&&fresh(r.checked_at,now)&&observation?.releaseAt===r.release_at?r.release_at:null,lastAnnouncedReleaseAt:revoked?null:r.release_at,
 changes:revoked?[]:JSON.parse(r.changes_json) as string[],evidence,lastError:r.last_error,createdAt:r.created_at,updatedAt:r.updated_at,
 notificationChannel:"in_app" as const};
}
export async function listWatches(db:WorkspaceDb,ownerId:string,now=nowIso()){
 return (await rows<WatchRow>(db,watchSelect(db)+" WHERE w.owner_id=? ORDER BY w.created_at DESC,w.id LIMIT 30",ownerId)).map(r=>toWatch(r,now));
}
export async function addWatch(db:WorkspaceDb,ownerId:string,input:unknown,now=nowIso()){
 const x=obj(input);consent(x.consent);
 const eventId=id(x.eventId,"eventId"),offerId=x.offerId==null?"":id(x.offerId,"offerId");
 const notifyStatus=bool(x.notifyStatus,"notifyStatus",true),notifyRelease=bool(x.notifyRelease,"notifyRelease",true);
 if(!notifyStatus&&!notifyRelease)return bad("Select at least one alert condition.");
 const event=await requireWatchableCatalogEvent(db,eventId,now);
 if(offerId&&!event.offers.some(o=>o.id===offerId))throw new WorkspaceError("OFFER_NOT_FOUND","Ticket offer is not in the catalog.",404);
 // Do not seed verified monitoring status from the browser. Fresh checks establish baseline.
 const targetId=crypto.randomUUID(),watchId=crypto.randomUUID();
 await db.batch([
 sql(`INSERT INTO workspace_watch_targets(id,event_id,offer_key,next_check_at) VALUES(?,?,?,?)
      ON CONFLICT(event_id,offer_key) DO NOTHING`,targetId,eventId,offerId,now),
 sql(`INSERT INTO workspace_watches(id,owner_id,target_id,enabled,notify_status,notify_release,created_at,updated_at)
 SELECT ?,?,t.id,1,?,?,?,? FROM workspace_watch_targets t
 WHERE t.event_id=? AND t.offer_key=? AND
 EXISTS(SELECT 1 FROM workspace_sessions s WHERE s.id=? AND s.expires_at>?) AND
 (((SELECT COUNT(*) FROM workspace_watches WHERE owner_id=?)<20 AND (SELECT COUNT(*) FROM workspace_watches WHERE target_id=t.id)<50) OR
 EXISTS(SELECT 1 FROM workspace_watches w WHERE w.owner_id=? AND w.target_id=t.id))
 ON CONFLICT(owner_id,target_id) DO UPDATE SET enabled=1,notify_status=excluded.notify_status,
 notify_release=excluded.notify_release,updated_at=excluded.updated_at`,
 watchId,ownerId,Number(notifyStatus),Number(notifyRelease),now,now,eventId,offerId,ownerId,now,ownerId,ownerId)
 ]);
 const watch=await one<WatchRow>(db,watchSelect(db)+" WHERE w.owner_id=? AND t.event_id=? AND t.offer_key=?",ownerId,eventId,offerId);
 if(!watch)throw new WorkspaceError("WATCH_LIMIT","A session can save at most 20 watches; a shared target supports at most 50 subscribers.",429);
 return toWatch(watch,now);
}
export async function changeWatch(db:WorkspaceDb,ownerId:string,input:unknown,now=nowIso()){
 const x=obj(input);consent(x.consent);const watchId=id(x.id);
 const enabled=bool(x.enabled,"enabled");
 const r=await one<{id:string}>(db,`UPDATE workspace_watches SET enabled=?,updated_at=? WHERE id=? AND owner_id=? RETURNING id`,Number(enabled),now,watchId,ownerId);
 if(!r)throw new WorkspaceError("NOT_FOUND","Watch not found.",404);
 const watch=await one<WatchRow>(db,watchSelect(db)+" WHERE w.owner_id=? AND w.id=?",ownerId,watchId);
 if(!watch)throw new WorkspaceError("NOT_FOUND","Watch not found.",404);
 return toWatch(watch,now);
}
export async function removeWatch(db:WorkspaceDb,ownerId:string,watchId:string):Promise<void>{
 const r=await one(db,"DELETE FROM workspace_watches WHERE id=? AND owner_id=? RETURNING id",id(watchId),ownerId);
 if(!r)throw new WorkspaceError("NOT_FOUND","Watch not found.",404);
}
type NotificationRow={id:string;watch_id:string;kind:string;old_value:string|null;new_value:string;observed_at:string;created_at:string;read_at:string|null;evidence_json:string;title:string};
export async function listNotifications(db:WorkspaceDb,ownerId:string){
 const result=await rows<NotificationRow>(db,`SELECT n.id,n.watch_id,c.kind,c.old_value,c.new_value,c.observed_at,n.created_at,n.read_at,c.evidence_json,e.title
 FROM workspace_notifications n JOIN workspace_watches w ON w.id=n.watch_id JOIN workspace_watch_changes c ON c.id=n.change_id
 JOIN workspace_watch_targets t ON t.id=c.target_id JOIN workspace_events e ON e.id=t.event_id
 WHERE w.owner_id=? ORDER BY n.created_at DESC,n.id LIMIT 50`,ownerId);
 return result.flatMap(n=>{
  const raw=JSON.parse(n.evidence_json) as Evidence[],evidence=currentEvidence(raw);
  if(!evidence.length||raw.length!==evidence.length)return [];
  return [{id:n.id,watchId:n.watch_id,title:n.title,kind:n.kind,oldValue:n.old_value,newValue:n.new_value,
 observedAt:n.observed_at,createdAt:n.created_at,readAt:n.read_at,evidence,channel:"in_app" as const,deliveryStatus:"stored" as const}];
 });
}
export async function markNotificationRead(db:WorkspaceDb,ownerId:string,notificationId:string,now=nowIso()){
 const r=await one<{id:string;read_at:string}>(db,`UPDATE workspace_notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND
 watch_id IN(SELECT id FROM workspace_watches WHERE owner_id=?) RETURNING id,read_at`,now,id(notificationId),ownerId);
 if(!r)throw new WorkspaceError("NOT_FOUND","Notification not found.",404);return {id:r.id,readAt:r.read_at};
}
