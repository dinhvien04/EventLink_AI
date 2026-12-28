import { artistKey, defaultNotificationPreferences, isSmartNotificationKind } from "../../contracts/notifications.ts";
import type { InboxNotification, NotificationSettingsResult, SmartNotificationKind } from "../../contracts/notifications.ts";
import type { Evidence } from "../../contracts/eventlink.ts";
import { sql, WorkspaceError, type QueryResult, type Statement, type WorkspaceDb } from "../db/client.ts";
import { bool, consent, id, instant, string } from "../db/validation.ts";
import { isNotificationInbox } from "../../lib/notifications.ts";
import type { NotificationCandidate, SmartNotificationStore } from "./port.ts";

const PAGE = 50;
const MAX_PAGES = 10;
const invalid = () => new WorkspaceError("INVALID_INPUT", "Invalid notification candidate or settings.", 400);
const inactive = () => new WorkspaceError("NOT_FOUND", "Active workspace not found.", 404);
const stale = () => new WorkspaceError("SMART_CONSENT_CONFLICT", "Settings changed concurrently. Refresh and retry.", 409);
const timestamp = (v: string) => instant(v,"timestamp") ?? (() => { throw invalid(); })();
const setTime = (now: string) => timestamp(now);
const activeOwner = (owner: string) => sql("SELECT id FROM workspace_sessions WHERE id=? AND expires_at>statement_timestamp()", owner);
// Lock the same owner as erasure before preference/follow mutation. Serializable
// batch also protects the max-30 predicate against concurrent new follow keys.
const lockOwner = (owner: string, at: string) => sql(
  "SELECT id FROM workspace_sessions WHERE id=? AND expires_at>GREATEST(?::timestamptz,statement_timestamp()) FOR UPDATE",owner,at);
const settingsQueries = (owner: string) => [
  sql("SELECT kind,enabled,updated_at FROM workspace_smart_notification_preferences WHERE owner_id=?",owner),
  sql(`SELECT artist_name,enabled,smart_updated_at AS updated_at FROM workspace_artist_subscriptions
    WHERE owner_id=? AND smart_updated_at IS NOT NULL ORDER BY artist_key LIMIT 31`,owner),
];
type PrefRow = {kind: SmartNotificationKind; enabled: number; updated_at: string};
type FollowRow = {artist_name: string; enabled: number; updated_at: string};
function settings(p: QueryResult, a: QueryResult): NotificationSettingsResult {
  const preferences = defaultNotificationPreferences();
  for (const row of p.rows as PrefRow[]) {
    if (!isSmartNotificationKind(row.kind)) throw invalid();
    preferences[row.kind] = {enabled:row.enabled===1,updatedAt:row.updated_at};
  }
  const artistFollows=(a.rows as FollowRow[]).map(r=>({name:r.artist_name,enabled:r.enabled===1,updatedAt:r.updated_at}));
  if (artistFollows.length>30) throw new WorkspaceError("SMART_NOTIFICATIONS_UNAVAILABLE","Artist settings exceed the supported limit.",503);
  return {preferences,artistFollows};
}
type InboxRow = {id:string; kind:InboxNotification["kind"]; title:string;event_id:string;offer_id:string|null;watch_id:string|null;
  artist_name:string|null;old_value:string|null;new_value:string;observed_at:string;created_at:string;read_at:string|null;evidence_json:string};
const inboxSql = `SELECT * FROM (
  SELECT n.id,c.kind,e.title,t.event_id,NULLIF(t.offer_key,'') AS offer_id,w.id AS watch_id,
    NULL::text AS artist_name,c.old_value,c.new_value,c.observed_at,n.created_at,n.read_at,c.evidence_json
  FROM workspace_notifications n JOIN workspace_watches w ON w.id=n.watch_id
  JOIN workspace_watch_changes c ON c.id=n.change_id JOIN workspace_watch_targets t ON t.id=c.target_id
  JOIN workspace_events e ON e.id=t.event_id WHERE w.owner_id=?
  UNION ALL
  SELECT n.id,n.smart_kind,n.smart_title,n.smart_event_id,n.smart_offer_id,n.smart_watch_id,
    n.smart_artist_name,n.smart_old_value,n.smart_new_value,n.smart_observed_at,n.created_at,n.read_at,n.smart_evidence_json
  FROM workspace_notifications n WHERE n.smart_owner_id=?
) AS inbox ORDER BY created_at DESC,id LIMIT 50`;
const unreadSql = `SELECT (SELECT count(*) FROM workspace_notifications n
  JOIN workspace_watches w ON w.id=n.watch_id WHERE w.owner_id=? AND n.read_at IS NULL)
  + (SELECT count(*) FROM workspace_notifications n WHERE n.smart_owner_id=? AND n.read_at IS NULL) AS count`;
function toInbox(r: InboxRow): InboxNotification {
  return {id:r.id,kind:r.kind,title:r.title,eventId:r.event_id,offerId:r.offer_id,watchId:r.watch_id,
    artistName:r.artist_name,oldValue:r.old_value,newValue:r.new_value,observedAt:r.observed_at,createdAt:r.created_at,
    readAt:r.read_at,evidence:JSON.parse(r.evidence_json) as Evidence[],channel:"in_app",deliveryStatus:"stored"};
}
function candidateInput(c: NotificationCandidate, now: string) {
  const at=timestamp(c.observedAt), processingAt=timestamp(now);
  if (!isSmartNotificationKind(c.kind) || !/^[a-f0-9]{64}$/.test(c.key) || at>processingAt ||
      !/^event_[a-f0-9]{24}$/.test(c.eventId) ||
      (c.previousEventId!==null&&!/^event_[a-f0-9]{24}$/.test(c.previousEventId)) ||
      (c.offerId!==null&&!/^offer_[a-f0-9]{24}$/.test(c.offerId))) throw invalid();
  const artist=c.kind==="ARTIST_CONCERT_NEW"?artistKey(c.artistName):null;
  if (c.kind==="ARTIST_CONCERT_NEW" ? (!artist||c.offerId!==null) : c.artistName!==null) throw invalid();
  string(c.title,"title",220); string(c.newValue,"newValue",1000);
  if (c.oldValue!==null) string(c.oldValue,"oldValue",1000);
  if (!Array.isArray(c.evidence)||!c.evidence.length||c.evidence.length>40) throw invalid();
  const proof = c.evidence.map(({id,url,title,sourceType,retrievedAt,claim,excerpt,limitations})=>
    ({id,url,title,sourceType,retrievedAt,claim,excerpt,limitations}));
  if (!proof.every(e=>typeof e.url==="string"&&e.url.startsWith("https://")&&
      (e.sourceType==="official_organizer"||e.sourceType==="authorized_seller")&&timestamp(e.retrievedAt)<=at)) throw invalid();
  // Fail closed on malformed wire values, bound the serialized proof, and never
  // persist internal candidate/owner metadata in evidence. Detector is the
  // trusted producer; this guard does not claim to re-verify source observations.
  const sample:InboxNotification={id:"smart:validation",kind:c.kind,title:c.title,eventId:c.eventId,offerId:c.offerId,
    watchId:null,artistName:c.artistName,oldValue:c.oldValue,newValue:c.newValue,observedAt:at,createdAt:processingAt,
    readAt:null,evidence:proof,channel:"in_app",deliveryStatus:"stored"};
  if(!isNotificationInbox({mode:"smart",notifications:[sample],unreadCount:1,unreadCountExact:true,
    preferences:defaultNotificationPreferences(),artistFollows:[]})) throw invalid();
  const evidenceJson=JSON.stringify(proof);
  if(Buffer.byteLength(evidenceJson)>128_000)throw invalid();
  return {at,processingAt,artist,evidenceJson};
}

/** One bounded, serializable write transaction per page. Every selected owner
 * and positive consent/watch/follow row is locked until insertion commits.
 * No SKIP LOCKED (would silently miss an eligible recipient). Revocation,
 * erasure and concurrent inserts contend and are retried by fromNeon's
 * rollback-only serialization/deadlock retry policy.
 */
function enqueuePage(c: NotificationCandidate, now: string, fence?: {token:string}): Statement {
  const {at,processingAt,artist,evidenceJson}=candidateInput(c,now);
  const isArtist=c.kind==="ARTIST_CONCERT_NEW";
  const match=isArtist?`JOIN workspace_artist_subscriptions a ON a.owner_id=p.owner_id AND a.artist_key=x.artist_key
      AND a.enabled=1 AND a.smart_updated_at IS NOT NULL AND a.smart_updated_at<=x.observed_at
    `:`JOIN LATERAL (
      SELECT w.id FROM workspace_watches w JOIN workspace_watch_targets t ON t.id=w.target_id
      WHERE w.owner_id=p.owner_id AND w.enabled=1 AND w.created_at<=x.observed_at AND w.updated_at<=x.observed_at
        AND (t.event_id=x.event_id OR t.event_id=x.previous_event_id)
        AND (x.offer_id IS NULL OR t.offer_key='' OR t.offer_key=x.offer_id)
        AND CASE WHEN x.kind IN ('SALE_UPCOMING','SALE_OPEN') THEN w.notify_release=1 ELSE w.notify_status=1 END
      ORDER BY w.id LIMIT 1 FOR SHARE OF w,t
    ) AS matched ON true`;
  // Lock the durable queue lease and exact enabled source in every fanout
  // transaction. A replacement lease cannot race a stale worker's inserts.
  const dispatch=fence?`dispatch AS MATERIALIZED (
      SELECT q.candidate_key FROM workspace_concert_notice_queue q
      JOIN workspace_concert_sources src ON src.id=q.source_id AND src.enabled=1 AND src.url=q.source_url AND src.kind='event'
      CROSS JOIN x WHERE q.candidate_key=x.candidate_key AND q.status='leased' AND q.lease_token=?
       AND q.lease_until>GREATEST(x.processing_at,clock_timestamp()) AND q.expires_at>GREATEST(x.processing_at,clock_timestamp())
      FOR SHARE OF q,src),`:"";
  return sql(`WITH x AS (SELECT ?::text AS candidate_key,?::text AS kind,?::text AS event_id,
      ?::text AS previous_event_id,?::text AS offer_id,?::text AS artist_key,?::text AS artist_name,
      ?::text AS title,?::text AS old_value,?::text AS new_value,?::timestamptz AS observed_at,
      ?::timestamptz AS processing_at,?::text AS evidence_json),
    ${dispatch} eligible AS MATERIALIZED (
      SELECT p.owner_id,s.expires_at,${isArtist?"NULL::text":"matched.id"} AS watch_id
      FROM x JOIN workspace_smart_notification_preferences p ON p.kind=x.kind
      JOIN workspace_sessions s ON s.id=p.owner_id
      ${match}
      WHERE p.enabled=1 AND p.updated_at<=x.observed_at ${fence?"AND EXISTS(SELECT 1 FROM dispatch)":""}
        AND s.created_at<=x.observed_at AND s.expires_at>GREATEST(x.processing_at,statement_timestamp())
        AND EXISTS (SELECT 1 FROM workspace_events e WHERE e.id=x.event_id AND e.category='concert')
        AND (x.offer_id IS NULL OR EXISTS (SELECT 1 FROM workspace_offers o WHERE o.event_id=x.event_id AND o.id=x.offer_id))
        AND NOT EXISTS (SELECT 1 FROM workspace_notifications n WHERE n.smart_owner_id=p.owner_id AND n.smart_candidate_key=x.candidate_key)
      ORDER BY p.owner_id LIMIT ${PAGE} FOR SHARE OF p,s${isArtist?",a":""}
    ), inserted AS (
      INSERT INTO workspace_notifications(id,created_at,smart_owner_id,smart_candidate_key,smart_watch_id,
        smart_kind,smart_event_id,smart_offer_id,smart_artist_name,smart_title,smart_old_value,smart_new_value,
        smart_observed_at,smart_evidence_json)
      SELECT 'smart:'||gen_random_uuid()::text,GREATEST(x.processing_at,statement_timestamp()),e.owner_id,x.candidate_key,e.watch_id,
        x.kind,x.event_id,x.offer_id,x.artist_name,x.title,x.old_value,x.new_value,x.observed_at,x.evidence_json
      FROM eligible e CROSS JOIN x
      WHERE e.expires_at>GREATEST(x.processing_at,clock_timestamp())
      ON CONFLICT(smart_owner_id,smart_candidate_key) DO NOTHING RETURNING id
    ) SELECT (SELECT count(*) FROM eligible) AS selected,(SELECT count(*) FROM inserted) AS inserted${fence?",EXISTS(SELECT 1 FROM dispatch) AS fenced":""}`,
    c.key,c.kind,c.eventId,c.previousEventId,c.offerId,artist,c.artistName,c.title,c.oldValue,c.newValue,at,processingAt,evidenceJson,...(fence?[fence.token]:[]));
}

/** PostgreSQL-only store. The API factory is explicitly disabled until the
 * operator has applied the reviewed migration and runtime grants. */
export function createNeonSmartNotificationStore(db: WorkspaceDb): SmartNotificationStore {
  if(db.dialect!=="postgres")throw new WorkspaceError("SMART_NOTIFICATIONS_UNAVAILABLE","Smart notifications require Neon.",503);
  return {
    async list(ownerId) {
      const owner=id(ownerId,"owner");
      const [active,p,a,inbox,unread]=await db.batch([activeOwner(owner),...settingsQueries(owner),
        sql(inboxSql,owner,owner),sql(unreadSql,owner,owner)]);
      if(!active.rows.length)throw inactive();
      return {...settings(p,a),notifications:(inbox.rows as InboxRow[]).map(toInbox),
        unreadCount:Number((unread.rows[0] as {count:number}).count)};
    },
    async markRead(ownerId, notificationId, now) {
      const owner=id(ownerId,"owner"), at=setTime(now);
      const [active, result]=await db.batch([lockOwner(owner,at),sql(`UPDATE workspace_notifications n
        SET read_at=COALESCE(n.read_at,?::timestamptz)
        WHERE n.id=? AND EXISTS (SELECT 1 FROM workspace_sessions s WHERE s.id=? AND s.expires_at>GREATEST(?::timestamptz,statement_timestamp()))
          AND (n.smart_owner_id=? OR n.watch_id IN (SELECT w.id FROM workspace_watches w WHERE w.owner_id=?))
        RETURNING n.id,n.read_at`,at,id(notificationId),owner,at,owner,owner)]);
      if(!active.rows.length||!result.rows.length)throw new WorkspaceError("NOT_FOUND","Notification not found.",404);
      const r=result.rows[0] as {id:string;read_at:string};return {id:r.id,readAt:r.read_at};
    },
    async setPreference(ownerId,input,now) {
      const owner=id(ownerId,"owner"),at=setTime(now);consent(input.consent);bool(input.enabled,"enabled");
      if(!isSmartNotificationKind(input.kind))throw invalid();
      const [active,written,p,a]=await db.batch([lockOwner(owner,at),sql(`INSERT INTO workspace_smart_notification_preferences
        (owner_id,kind,enabled,requested_at,updated_at)
        SELECT id,?,?,?::timestamptz,GREATEST(?::timestamptz,clock_timestamp()) FROM workspace_sessions
        WHERE id=? AND expires_at>GREATEST(?::timestamptz,statement_timestamp())
        ON CONFLICT(owner_id,kind) DO UPDATE SET enabled=excluded.enabled,requested_at=excluded.requested_at,
          updated_at=CASE WHEN workspace_smart_notification_preferences.requested_at=excluded.requested_at
            AND workspace_smart_notification_preferences.enabled=excluded.enabled
            THEN workspace_smart_notification_preferences.updated_at ELSE excluded.updated_at END
        WHERE workspace_smart_notification_preferences.requested_at<excluded.requested_at
          OR (workspace_smart_notification_preferences.requested_at=excluded.requested_at
            AND (excluded.enabled=0 OR workspace_smart_notification_preferences.enabled=1))
        RETURNING owner_id`,input.kind,Number(input.enabled),at,at,owner,at),...settingsQueries(owner)]);
      if(!active.rows.length)throw inactive();
      if(!written.rows.length)throw stale();
      return settings(p,a);
    },
    async setArtistFollow(ownerId,input,now) {
      const owner=id(ownerId,"owner"),at=setTime(now);consent(input.consent);bool(input.enabled,"enabled");
      const key=artistKey(input.name);if(!key)throw invalid();
      const name=input.name.normalize("NFC").trim().replace(/\s+/gu," ");
      const [active,written,p,a]=await db.batch([lockOwner(owner,at),sql(`INSERT INTO workspace_artist_subscriptions
        (id,owner_id,artist_key,artist_name,enabled,created_at,updated_at,smart_requested_at,smart_updated_at)
        SELECT gen_random_uuid()::text,s.id,?,?,?,?::timestamptz,GREATEST(?::timestamptz,clock_timestamp()),
          ?::timestamptz,GREATEST(?::timestamptz,clock_timestamp())
        FROM workspace_sessions s WHERE s.id=? AND s.expires_at>GREATEST(?::timestamptz,statement_timestamp())
          AND ((SELECT count(*) FROM workspace_artist_subscriptions a WHERE a.owner_id=s.id AND a.smart_updated_at IS NOT NULL)<30
            OR EXISTS (SELECT 1 FROM workspace_artist_subscriptions a WHERE a.owner_id=s.id AND a.artist_key=? AND a.smart_updated_at IS NOT NULL))
        ON CONFLICT(owner_id,artist_key) DO UPDATE SET artist_name=excluded.artist_name,enabled=excluded.enabled,
          updated_at=excluded.updated_at,smart_requested_at=excluded.smart_requested_at,
          smart_updated_at=CASE WHEN workspace_artist_subscriptions.smart_requested_at=excluded.smart_requested_at
            AND workspace_artist_subscriptions.enabled=excluded.enabled
            THEN workspace_artist_subscriptions.smart_updated_at ELSE excluded.smart_updated_at END
        WHERE workspace_artist_subscriptions.smart_requested_at IS NULL
          OR workspace_artist_subscriptions.smart_requested_at<excluded.smart_requested_at
          OR (workspace_artist_subscriptions.smart_requested_at=excluded.smart_requested_at
            AND (excluded.enabled=0 OR workspace_artist_subscriptions.enabled=1))
        RETURNING id`,key,name,Number(input.enabled),at,at,at,at,owner,at,key),...settingsQueries(owner)]);
      if(!active.rows.length)throw inactive();
      const current=settings(p,a);
      if(!written.rows.length) {
        if(current.artistFollows.length>=30&&!current.artistFollows.some(f=>artistKey(f.name)===key))
          throw new WorkspaceError("ARTIST_FOLLOW_LIMIT","A workspace supports at most 30 artist follows.",429);
        throw stale();
      }
      return current;
    },
    async enqueueEligible(candidate,now,fence) {
      const stmt=enqueuePage(candidate,now,fence);let stored=0;
      // Each page excludes already-stored keys. This is a durable progress
      // marker even after timeout, process crash or a concurrent fanout.
      for(let page=0;page<MAX_PAGES;page++){
        // The cron's wall-clock budget also applies BETWEEN fanout pages.
        // A single bounded driver request may finish beyond it; any remaining
        // recipients are recovered by the same durable candidate key.
        if(fence?.deadlineAt!==undefined&&Date.now()>=fence.deadlineAt)
          throw new WorkspaceError("SMART_FANOUT_RETRY","Notification fanout exceeded the drain budget.",503);
        const [result]=await db.batch([stmt]);
        const r=result.rows[0] as {selected:number;inserted:number;fenced?:boolean};
        if(fence&&!r.fenced)throw new WorkspaceError("SMART_FANOUT_RETRY","Notification lease no longer valid.",503);
        stored+=Number(r.inserted);
        if(Number(r.selected)<PAGE)return stored;
      }
      // No silent truncation: caller retries the SAME candidate key. Completed
      // page inserts survive and are skipped; no new consent is backfilled.
      throw new WorkspaceError("SMART_FANOUT_RETRY","Notification fanout needs another bounded retry.",503);
    },
  };
}
