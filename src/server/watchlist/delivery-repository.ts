/**
 * Sprint 4 notification persistence: PostgreSQL-only, server-side, opt-in external
 * delivery infrastructure. Does not send email/push, schedule jobs, or expose HTTP.
 * Existing watchlist remains the canonical in-app notification system.
 */
import { one, rows, sql, WorkspaceError } from "../db/client.ts";
import type { WorkspaceDb } from "../db/client.ts";

export type DeliveryChannel = "email" | "push";
export type DeliveryStatus = "pending" | "leased" | "sent" | "dead";
export interface ArtistSubscription {
  id: string;
  ownerId: string;
  artistKey: string;
  artistName: string;
  enabled: boolean;
  notifyStatus: boolean;
  notifyRelease: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface DeliveryClaim {
  id: string;
  notificationId: string;
  channel: DeliveryChannel;
  leaseToken: string;
  attemptNumber: number;
  leaseUntil: string;
}
type ArtistRow = {
  id:string;owner_id:string;artist_key:string;artist_name:string;enabled:number;
  notify_status:number;notify_release:number;created_at:string;updated_at:string;
};
type ClaimRow = {
  id:string;notification_id:string;channel:DeliveryChannel;lease_token:string;
  attempt_count:number;leased_until:string;
};
const requirePg = (db:WorkspaceDb):void => {
  if (db.dialect !== "postgres") throw new Error("Notification outbox requires PostgreSQL");
};
const nonempty = (value:string, name:string, max:number):string => {
  if(typeof value!=="string" || !value.trim() || value.length>max || /[\x00-\x1f\x7f]/.test(value))
    throw new WorkspaceError("BAD_REQUEST",`Invalid ${name}.`);
  return value.trim();
};
const time = (value:string):string => {
  if(!Number.isFinite(Date.parse(value))) throw new WorkspaceError("BAD_REQUEST","Invalid timestamp.");
  return new Date(value).toISOString();
};
const toArtist = (r:ArtistRow):ArtistSubscription => ({
  id:r.id,ownerId:r.owner_id,artistKey:r.artist_key,artistName:r.artist_name,
  enabled:r.enabled===1,notifyStatus:r.notify_status===1,notifyRelease:r.notify_release===1,
  createdAt:r.created_at,updatedAt:r.updated_at,
});

/** Artist name matching is NOT inferred by the database.
 * Agent B must hand off an explicitly verified, stable artistKey.
 * Owner ID is always trusted server session state, never untrusted input.
 */
export async function upsertArtistSubscription(db:WorkspaceDb, ownerId:string, input:{
  artistKey:string;artistName:string;enabled?:boolean;notifyStatus?:boolean;notifyRelease?:boolean;
}, now=new Date().toISOString()):Promise<ArtistSubscription> {
  requirePg(db);
  const key=nonempty(input.artistKey,"artistKey",160).normalize("NFC").replace(/\s+/gu," ").toLocaleLowerCase("vi");
  const name=nonempty(input.artistName,"artistName",200);
  const owner=nonempty(ownerId,"ownerId",180);
  const enabled=input.enabled===true, status=input.notifyStatus!==false, release=input.notifyRelease!==false;
  if(!status&&!release)throw new WorkspaceError("BAD_REQUEST","Select an alert condition.");
  const id=crypto.randomUUID(), at=time(now);
  const row=await one<ArtistRow>(db,`INSERT INTO workspace_artist_subscriptions
   (id,owner_id,artist_key,artist_name,enabled,notify_status,notify_release,created_at,updated_at)
   SELECT ?,s.id,?,?,?,?,?,?,? FROM workspace_sessions s
   WHERE s.id=? AND s.expires_at>?
   ON CONFLICT(owner_id,artist_key) DO UPDATE SET
     artist_name=excluded.artist_name,enabled=excluded.enabled,
     notify_status=excluded.notify_status,notify_release=excluded.notify_release,
     updated_at=excluded.updated_at
   WHERE workspace_artist_subscriptions.smart_updated_at IS NULL
   RETURNING *`,id,key,name,Number(enabled),Number(status),Number(release),at,at,owner,at);
  if(!row)throw new WorkspaceError("UNAUTHORIZED","Active session required.",401);
  return toArtist(row);
}
export async function listArtistSubscriptions(db:WorkspaceDb,ownerId:string):Promise<ArtistSubscription[]> {
  requirePg(db);
  return (await rows<ArtistRow>(db,`SELECT a.* FROM workspace_artist_subscriptions a
  JOIN workspace_sessions s ON s.id=a.owner_id
  WHERE a.owner_id=? AND s.expires_at>now()
  ORDER BY a.created_at DESC,a.id LIMIT 50`,nonempty(ownerId,"ownerId",180))).map(toArtist);
}

/** Explicit preference update. False is the default for both external channels. */
export async function setDeliveryPreferences(db:WorkspaceDb,ownerId:string, preferences:{
  emailEnabled:boolean;pushEnabled:boolean;
},now=new Date().toISOString()):Promise<void>{
  requirePg(db);
  if(typeof preferences.emailEnabled!=="boolean"||typeof preferences.pushEnabled!=="boolean")
    throw new WorkspaceError("BAD_REQUEST","Boolean channel preferences required.");
  const at=time(now);
  const result=await one<{owner_id:string}>(db,`INSERT INTO workspace_notification_delivery_preferences
    (owner_id,email_enabled,push_enabled,updated_at)
    SELECT s.id,?,?,? FROM workspace_sessions s WHERE s.id=? AND s.expires_at>?
    ON CONFLICT(owner_id) DO UPDATE SET
      email_enabled=excluded.email_enabled,push_enabled=excluded.push_enabled,
      updated_at=excluded.updated_at RETURNING owner_id`,
    Number(preferences.emailEnabled),Number(preferences.pushEnabled),at,nonempty(ownerId,"ownerId",180),at);
  if(!result)throw new WorkspaceError("UNAUTHORIZED","Active session required.",401);
}

/** Idempotent opt-in enqueue: no raw destination, no sender, no side effects.
 * Identity is (existing inbox notification_id, channel) and persists under retry.
 */
export async function enqueueDelivery(db:WorkspaceDb,ownerId:string,notificationId:string,
 channel:DeliveryChannel,now=new Date().toISOString()):Promise<{id:string;status:DeliveryStatus}|null>{
  requirePg(db);
  if(channel!=="email"&&channel!=="push")throw new WorkspaceError("BAD_REQUEST","Invalid channel.");
  const at=time(now);
  const inserted=await one<{id:string;status:DeliveryStatus}>(db,`INSERT INTO workspace_notification_outbox
    (id,notification_id,channel,available_at,created_at,updated_at)
    SELECT ?,n.id,?,?,?,? FROM workspace_notifications n
    JOIN workspace_watches w ON w.id=n.watch_id
    JOIN workspace_sessions s ON s.id=w.owner_id
    JOIN workspace_notification_delivery_preferences p ON p.owner_id=s.id
    WHERE n.id=? AND s.id=? AND s.expires_at>?
      AND w.enabled=1 AND n.created_at>=p.updated_at AND w.created_at<=n.created_at AND ((?='email' AND p.email_enabled=1) OR (?='push' AND p.push_enabled=1))
    ON CONFLICT(notification_id,channel) DO NOTHING RETURNING id,status`,
    crypto.randomUUID(),channel,at,at,at,
    nonempty(notificationId,"notificationId",240),nonempty(ownerId,"ownerId",180),at,channel,channel);
  if(inserted)return inserted;
  return one<{id:string;status:DeliveryStatus}>(db,`SELECT o.id,o.status
   FROM workspace_notification_outbox o
   JOIN workspace_notifications n ON n.id=o.notification_id
   JOIN workspace_watches w ON w.id=n.watch_id
   JOIN workspace_notification_delivery_preferences p ON p.owner_id=w.owner_id
   JOIN workspace_sessions s ON s.id=w.owner_id
   WHERE n.id=? AND w.owner_id=? AND o.channel=? AND w.enabled=1 AND s.expires_at>?
     AND n.created_at>=p.updated_at AND w.created_at<=n.created_at
     AND ((o.channel='email' AND p.email_enabled=1)
       OR (o.channel='push' AND p.push_enabled=1))`,notificationId,ownerId,channel,at);
}

/** Claim at most one row atomically. SKIP LOCKED prevents parallel workers
 * claiming the same delivery. A lease timeout allows recovery after worker crash.
 * No provider call belongs inside this transaction.
 */
export async function claimDelivery(db:WorkspaceDb,now=new Date().toISOString(),leaseSeconds=60):Promise<DeliveryClaim|null>{
  requirePg(db);
  if(!Number.isSafeInteger(leaseSeconds)||leaseSeconds<10||leaseSeconds>900)
    throw new WorkspaceError("BAD_REQUEST","Invalid lease duration.");
  const at=time(now), until=new Date(Date.parse(at)+leaseSeconds*1000).toISOString();
  const token=crypto.randomUUID(),attemptId=crypto.randomUUID();
  const claimed=await one<ClaimRow>(db,`WITH candidate AS (
     SELECT o.id,o.lease_token AS previous_token
       FROM workspace_notification_outbox o
       JOIN workspace_notifications n ON n.id=o.notification_id
       JOIN workspace_watches w ON w.id=n.watch_id
       JOIN workspace_sessions s ON s.id=w.owner_id
       JOIN workspace_notification_delivery_preferences p ON p.owner_id=s.id
     WHERE o.attempt_count<o.max_attempts AND w.enabled=1 AND s.expires_at>?
       AND n.created_at>=p.updated_at AND w.created_at<=n.created_at
       AND ((o.channel='email' AND p.email_enabled=1)
         OR (o.channel='push' AND p.push_enabled=1))
       AND ((o.status='pending' AND o.available_at<=?)
         OR (o.status='leased' AND o.leased_until<=?))
     ORDER BY o.available_at,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
   ), claimed AS (
     UPDATE workspace_notification_outbox o SET
       status='leased',lease_token=?,leased_until=?,attempt_count=o.attempt_count+1,updated_at=?
     FROM candidate c WHERE o.id=c.id
     RETURNING o.id,o.notification_id,o.channel,o.lease_token,o.attempt_count,o.leased_until
   ), expired AS (
     UPDATE workspace_notification_attempts a
       SET outcome='lease_expired',completed_at=?
     FROM candidate c WHERE a.outbox_id=c.id AND a.lease_token=c.previous_token
       AND c.previous_token IS NOT NULL AND a.outcome='claimed'
     RETURNING a.id
   ), attempt AS (
     INSERT INTO workspace_notification_attempts(id,outbox_id,attempt_number,lease_token,started_at)
     SELECT ?,id,attempt_count,lease_token,? FROM claimed
     RETURNING id
   )
   SELECT c.* FROM claimed c JOIN attempt a ON true`,
   at,at,at,token,until,at,at,attemptId,at);
  return claimed?{id:claimed.id,notificationId:claimed.notification_id,channel:claimed.channel,
    leaseToken:claimed.lease_token,attemptNumber:claimed.attempt_count,leaseUntil:claimed.leased_until}:null;
}

/** Exactly one worker can acknowledge an active claim using its fencing token.
 * Duplicate or late acks change zero rows and never overwrite a newer claim.
 * Failure retries use bounded exponential delay (seconds), with a 24h cap.
 * A 'sent' receipt means the sender confirmed acceptance, NOT end-user delivery.
 */
export async function finishDelivery(db:WorkspaceDb,claim:DeliveryClaim,outcome:"sent"|"retry",
 now=new Date().toISOString(),errorCode?:string):Promise<boolean>{
  requirePg(db);
  const at=time(now);
  const code=errorCode?nonempty(errorCode,"errorCode",100):null;
  const attempt=claim.attemptNumber;
  if(!Number.isSafeInteger(attempt)||attempt<1)throw new WorkspaceError("BAD_REQUEST","Invalid attempt.");
  const retryAt=new Date(Date.parse(at)+Math.min(86400,60*Math.pow(2,Math.min(attempt-1,10)))*1000).toISOString();
  const row=await one<{id:string}>(db,`WITH changed AS (
   UPDATE workspace_notification_outbox o SET
     status=CASE WHEN ?='sent' THEN 'sent'
       WHEN o.attempt_count>=o.max_attempts THEN 'dead' ELSE 'pending' END,
     sent_at=CASE WHEN ?='sent' THEN ?::timestamptz ELSE NULL END,
     available_at=CASE WHEN ?='retry' THEN ?::timestamptz ELSE o.available_at END,
     lease_token=NULL,leased_until=NULL,last_error=?,updated_at=?
   WHERE o.id=? AND o.status='leased' AND o.lease_token=?
     AND o.leased_until>?::timestamptz AND o.attempt_count=?
   RETURNING o.id,o.status
   ), attempts AS (
     UPDATE workspace_notification_attempts a SET
       outcome=CASE WHEN c.status='sent' THEN 'sent'
         WHEN c.status='dead' THEN 'dead' ELSE 'retry' END,
       completed_at=?,error_code=?
     FROM changed c WHERE a.outbox_id=c.id AND a.lease_token=?
       AND a.attempt_number=? AND a.outcome='claimed'
     RETURNING a.id
   )
   SELECT c.id FROM changed c JOIN attempts a ON true`,
    outcome,outcome,at,outcome,retryAt,code,at,claim.id,claim.leaseToken,at,attempt,at,code,claim.leaseToken,attempt);
  return row!==null;
}

/** Terminalize an expired final attempt without sending or retrying it. */
export async function reapExhaustedDeliveries(db:WorkspaceDb,now=new Date().toISOString()):Promise<number>{
  requirePg(db);const at=time(now);
  const result=await db.query(sql(`WITH expired AS (
     UPDATE workspace_notification_outbox SET status='dead',lease_token=NULL,
       leased_until=NULL,updated_at=?,last_error='lease_expired'
     WHERE id IN (SELECT id FROM workspace_notification_outbox
        WHERE status='leased' AND leased_until<=? AND attempt_count>=max_attempts
        ORDER BY leased_until,id LIMIT 50 FOR UPDATE SKIP LOCKED)
     RETURNING id
   ), closed AS (
     UPDATE workspace_notification_attempts a SET outcome='lease_expired',completed_at=?
     FROM expired e WHERE a.outbox_id=e.id AND a.outcome='claimed'
     RETURNING a.id
   )
   SELECT count(*)::integer AS count FROM expired`,at,at,at));
  return Number((result.rows[0] as {count?:number}|undefined)?.count??0);
}
