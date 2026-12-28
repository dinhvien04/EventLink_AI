// Test-only SQLite persistence adapter; never imported by runtime, not Neon parity.
import { createHash } from "node:crypto";
import { artistKey, defaultNotificationPreferences, isSmartNotificationKind, type InboxNotification, type NotificationSettingsResult } from "../../src/contracts/notifications.ts";
import type { Evidence } from "../../src/contracts/eventlink.ts";
import { sql, WorkspaceError, type WorkspaceDb, type QueryResult } from "../../src/server/db/client.ts";
import { consent, id, instant, nowIso, string } from "../../src/server/db/validation.ts";
import { evidenceInput } from "../../src/server/db/catalog.ts";
import type { NotificationCandidate, SmartNotificationStore } from "../../src/server/notifications/port.ts";

type InboxRow = {
 id:string; kind:InboxNotification["kind"]; title:string; event_id:string|null; offer_id:string|null;
 watch_id:string|null; artist_name:string|null; old_value:string|null; new_value:string;
 observed_at:string; created_at:string; read_at:string|null; evidence_json:string;
};
type PrefRow = {kind:string;enabled:number;updated_at:string};
type FollowRow = {artist_name:string;enabled:number;updated_at:string};
const missing = () => new WorkspaceError("NOT_FOUND","Notification or active workspace not found.",404);
const invalid = () => new WorkspaceError("INVALID_INPUT","Invalid notification operation.",400);
const cap = 100;
const maxFanoutBatches = 4;
function time(value:string) {
 const normalized=instant(value,"notification time");
 if(!normalized||normalized!==value) throw invalid();
 return normalized;
}
const rowset=<T>(r:QueryResult)=>r.rows as T[];
const aliveSql="SELECT id FROM workspace_sessions WHERE id=? AND expires_at>?";
function settingsStatements(owner:string) {
 return [
  sql("SELECT kind,enabled,updated_at FROM workspace_smart_notification_preferences WHERE owner_id=?",owner),
  sql("SELECT artist_name,enabled,updated_at FROM workspace_artist_subscriptions WHERE owner_id=? ORDER BY created_at DESC,id LIMIT 31",owner),
 ];
}
function decodeSettings(pref:QueryResult, follows:QueryResult):NotificationSettingsResult {
 const preferences=defaultNotificationPreferences();
 for(const p of rowset<PrefRow>(pref)) if(isSmartNotificationKind(p.kind)) preferences[p.kind]={enabled:p.enabled===1,updatedAt:p.updated_at};
 const artists=rowset<FollowRow>(follows);
 if(artists.length>30) throw new WorkspaceError("ARTIST_LIMIT","Artist follow limit exceeded; contact support.",409);
 return {preferences,artistFollows:artists.map(a=>({name:a.artist_name,enabled:a.enabled===1,updatedAt:a.updated_at}))};
}
const legacy = `SELECT n.id,c.kind,e.title,t.event_id,NULLIF(t.offer_key,'') AS offer_id,w.id AS watch_id,
 CAST(NULL AS TEXT) AS artist_name,c.old_value,c.new_value,c.observed_at,n.created_at,n.read_at,c.evidence_json
 FROM workspace_notifications n JOIN workspace_watches w ON w.id=n.watch_id
 JOIN workspace_watch_changes c ON c.id=n.change_id JOIN workspace_watch_targets t ON t.id=c.target_id
 JOIN workspace_events e ON e.id=t.event_id WHERE w.owner_id=?`;
const smart = `SELECT id,kind,title,event_id,offer_id,CAST(NULL AS TEXT) AS watch_id,artist_name,old_value,new_value,
 observed_at,created_at,read_at,evidence_json FROM workspace_smart_notifications WHERE owner_id=?`;
function notification(n:InboxRow):InboxNotification {
 return {id:n.id,kind:n.kind,title:n.title,eventId:n.event_id,offerId:n.offer_id,watchId:n.watch_id,artistName:n.artist_name,
 oldValue:n.old_value,newValue:n.new_value,observedAt:n.observed_at,createdAt:n.created_at,readAt:n.read_at,
 evidence:JSON.parse(n.evidence_json) as Evidence[],channel:"in_app",deliveryStatus:"stored"};
}
function validateCandidate(c:NotificationCandidate,now:string,fenced=false) {
 time(now);time(c.observedAt);
 if(!/^[a-f0-9]{64}$/.test(c.key)||!isSmartNotificationKind(c.kind)||c.observedAt>now||
  (!fenced&&Date.parse(now)-Date.parse(c.observedAt)>120_000)||!/^event_[a-f0-9]{24}$/.test(c.eventId)||
  (c.previousEventId!==null&&!/^event_[a-f0-9]{24}$/.test(c.previousEventId))||
  (c.offerId!==null&&!/^offer_[a-f0-9]{24}$/.test(c.offerId))||
  !c.evidence.length||c.evidence.length>40||
  (c.kind==="ARTIST_CONCERT_NEW"?!artistKey(c.artistName):c.artistName!==null)) throw invalid();
 string(c.title,"title",220);string(c.newValue,"new value",500);
 if(c.oldValue!==null)string(c.oldValue,"old value",500);
 return JSON.stringify(c.evidence.map(evidenceInput));
}
/** Real SQL store. Production binding is explicitly gated; no mock or
 * persistence fallback. Batch provides serializable PostgreSQL transactions
 * and SQLite/D1 serialized writes. All eligibility predicates are in SQL. */
export function createDurableSmartNotificationStore(db:WorkspaceDb):SmartNotificationStore {
 async function list(owner:string) {
  const now=nowIso();
  const [session,preferences,follows,inbox,count]=await db.batch([
   sql(aliveSql,owner,now),...settingsStatements(owner),
   sql(`SELECT * FROM (${legacy} UNION ALL ${smart}) AS inbox ORDER BY created_at DESC,id LIMIT 50`,owner,owner),
   sql(`SELECT (SELECT COUNT(*) FROM workspace_notifications n JOIN workspace_watches w ON w.id=n.watch_id WHERE w.owner_id=? AND n.read_at IS NULL)
    +(SELECT COUNT(*) FROM workspace_smart_notifications WHERE owner_id=? AND read_at IS NULL) AS n`,owner,owner),
  ]);
  if(!session.rows.length)throw missing();
  return {...decodeSettings(preferences,follows),notifications:rowset<InboxRow>(inbox).map(notification),unreadCount:Number(count.rows[0]?.n)};
 }
 return {
  list,
  async markRead(owner,notificationId,now){
   time(now);id(notificationId);
   const [smartRead,legacyRead]=await db.batch([
    sql(`UPDATE workspace_smart_notifications SET read_at=COALESCE(read_at,?) WHERE owner_id=? AND id=? AND EXISTS(${aliveSql}) RETURNING id,read_at`,now,owner,notificationId,owner,now),
    sql(`UPDATE workspace_notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND watch_id IN(SELECT id FROM workspace_watches WHERE owner_id=?) AND EXISTS(${aliveSql}) RETURNING id,read_at`,now,notificationId,owner,owner,now)
   ]);
   const result=rowset<{id:string;read_at:string}>(smartRead)[0]??rowset<{id:string;read_at:string}>(legacyRead)[0];
   if(!result)throw missing();return {id:result.id,readAt:result.read_at};
  },
  async setPreference(owner,input,now){
   time(now);consent(input.consent);
   if(!isSmartNotificationKind(input.kind)||typeof input.enabled!=="boolean")throw invalid();
   const [write,p,f]=await db.batch([
    sql(`INSERT INTO workspace_smart_notification_preferences(owner_id,kind,enabled,updated_at)
     SELECT id,?,?,? FROM workspace_sessions WHERE id=? AND expires_at>?
     ON CONFLICT(owner_id,kind) DO UPDATE SET enabled=excluded.enabled,updated_at=CASE WHEN workspace_smart_notification_preferences.enabled=excluded.enabled THEN workspace_smart_notification_preferences.updated_at ELSE excluded.updated_at END
     WHERE workspace_smart_notification_preferences.updated_at<=excluded.updated_at RETURNING owner_id`,input.kind,Number(input.enabled),now,owner,now),
    ...settingsStatements(owner)
   ]);
   if(!write.rows.length)throw missing();return decodeSettings(p,f);
  },
  async setArtistFollow(owner,input,now){
   time(now);consent(input.consent);
   const key=artistKey(input.name);
   if(!key||typeof input.enabled!=="boolean")throw invalid();
   const name=input.name.normalize("NFC").trim().replace(/\s+/gu," ");
   // Same table and exact key as PR #25. Artist name is a user-entered filter,
   // not verified identity; only an evidence-backed exact performer matches.
   // Keep a disabled tombstone with its consent timestamp so a delayed
   // older follow request cannot recreate a subscription after revocation.
   const [session,write,p,f]=await db.batch([
    sql(aliveSql,owner,now),
    sql(`INSERT INTO workspace_artist_subscriptions(id,owner_id,artist_key,artist_name,enabled,notify_status,notify_release,created_at,updated_at)
     SELECT ?,id,?,?,?,1,1,?,? FROM workspace_sessions WHERE id=? AND expires_at>? AND
     (EXISTS(SELECT 1 FROM workspace_artist_subscriptions WHERE owner_id=? AND artist_key=?) OR
      ((SELECT COUNT(*) FROM workspace_artist_subscriptions WHERE owner_id=?)<30))
     ON CONFLICT(owner_id,artist_key) DO UPDATE SET artist_name=excluded.artist_name,enabled=excluded.enabled,
     updated_at=CASE WHEN workspace_artist_subscriptions.enabled=excluded.enabled THEN workspace_artist_subscriptions.updated_at ELSE excluded.updated_at END
     WHERE workspace_artist_subscriptions.updated_at<=excluded.updated_at RETURNING id`,
     crypto.randomUUID(),key,name,Number(input.enabled),now,now,owner,now,owner,key,owner),
    ...settingsStatements(owner)
   ]);
   if(!session.rows.length)throw missing();
   if(input.enabled&&!write.rows.length)throw new WorkspaceError("ARTIST_LIMIT","At most 30 artist subscriptions per workspace.",429);
   return decodeSettings(p,f);
  },
  async enqueueEligible(candidate,now,fence){
   const evidence=validateCandidate(candidate,now,!!fence);
   const fenceSql=fence?" AND EXISTS(SELECT 1 FROM workspace_concert_notice_queue q JOIN workspace_concert_sources src ON src.id=q.source_id WHERE q.candidate_key=? AND q.status='leased' AND q.lease_token=? AND q.lease_until>? AND q.expires_at>? AND src.enabled=1 AND src.url=q.source_url)":"";
   const fenceParams=fence?[candidate.key,fence.token,now,now]:[];
   const artist=candidate.kind==="ARTIST_CONCERT_NEW", release=candidate.kind==="SALE_UPCOMING"||candidate.kind==="SALE_OPEN";
   const matching=artist
    ? "EXISTS(SELECT 1 FROM workspace_artist_subscriptions a WHERE a.owner_id=p.owner_id AND a.artist_key=? AND a.enabled=1 AND a.created_at<=? AND a.updated_at<=?)"
    : `EXISTS(SELECT 1 FROM workspace_watches w JOIN workspace_watch_targets t ON t.id=w.target_id WHERE w.owner_id=p.owner_id AND w.enabled=1 AND w.created_at<=? AND w.updated_at<=?
       AND (t.event_id=? OR t.event_id=?) AND (? IS NULL OR t.offer_key='' OR t.offer_key=?) AND w.${release?"notify_release":"notify_status"}=1)`;
   // Explicit cast avoids PostgreSQL indeterminate null parameter type.
   const predicate=matching.replace("? IS NULL","CAST(? AS TEXT) IS NULL");
   const matchParams=artist?[artistKey(candidate.artistName),candidate.observedAt,candidate.observedAt]:
    [candidate.observedAt,candidate.observedAt,candidate.eventId,candidate.previousEventId,candidate.offerId,candidate.offerId];
   let total=0;
   for(let batch=0;batch<maxFanoutBatches;batch++){
   const [eligible]=await db.batch([sql(`SELECT p.owner_id FROM workspace_smart_notification_preferences p JOIN workspace_sessions s ON s.id=p.owner_id
    WHERE p.kind=? AND p.enabled=1 AND p.updated_at<=? AND s.expires_at>? AND ${predicate}
    AND NOT EXISTS(SELECT 1 FROM workspace_smart_notifications n WHERE n.owner_id=p.owner_id AND n.candidate_key=?)${fenceSql}
    ORDER BY p.owner_id LIMIT ${cap}`,candidate.kind,candidate.observedAt,now,...matchParams,candidate.key,...fenceParams)]);
   // Select is only a bounded worklist, NEVER authorization. Recheck every
   // predicate during each atomic INSERT; row locks fence revokes/erasure in
   // PostgreSQL, serializable batch retries write conflicts. The unique key
   // protects concurrent/replayed recipients.
   const owners=rowset<{owner_id:string}>(eligible);
   if(!owners.length)return total;
   const mutations=owners.map(({owner_id:owner})=>{
    const notificationId="smart_"+createHash("sha256").update(JSON.stringify([owner,candidate.key])).digest("hex");
    const lock = db.dialect==="postgres" ? " FOR SHARE OF p,s" : "";
    // Lock actual watch/follow rows too, not a guessed pre-read result.
    const eligibility= db.dialect==="postgres" ? predicate.replace(/\)$/, " FOR SHARE)") : predicate;
    return sql(`INSERT INTO workspace_smart_notifications(id,owner_id,candidate_key,kind,event_id,offer_id,artist_name,title,old_value,new_value,observed_at,created_at,evidence_json)
     SELECT ?,p.owner_id,?,?,?,?,?,?,?,?,?,?,? FROM workspace_smart_notification_preferences p JOIN workspace_sessions s ON s.id=p.owner_id
     WHERE p.owner_id=? AND p.kind=? AND p.enabled=1 AND p.updated_at<=? AND s.expires_at>? AND ${eligibility}${fenceSql}${lock}
     ON CONFLICT(owner_id,candidate_key) DO NOTHING RETURNING id`,notificationId,candidate.key,candidate.kind,candidate.eventId,candidate.offerId,candidate.artistName,candidate.title,candidate.oldValue,candidate.newValue,candidate.observedAt,now,evidence,owner,candidate.kind,candidate.observedAt,now,...matchParams,...fenceParams);
   });
   const results=await db.batch(mutations);
   total+=results.reduce((n,r)=>n+r.rows.length,0);
   if(owners.length<cap)return total;
   }
   // Never silently claim the entire fanout was handled. A retry of the same
   // fresh candidate skips already stored owners; older observations fail closed.
   throw new WorkspaceError("SMART_NOTIFICATION_FANOUT_LIMIT","Notification fanout was bounded; retry the verified observation.",503);
  },
 };
}
