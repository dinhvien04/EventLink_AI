import type { InboxNotification, NotificationInbox, NotificationKind, NotificationMutation, NotificationSettingsResult } from "../../contracts/notifications.ts";
import { artistKey, isSmartNotificationKind, SMART_NOTIFICATION_KINDS } from "../../contracts/notifications.ts";
import { getWorkspaceDb, WorkspaceError, type WorkspaceDb } from "../db/client.ts";
import { expiredCookie, failure, guardOrigin, readJson, success, workspaceRoute } from "../db/session.ts";
import { id, nowIso, obj } from "../db/validation.ts";
import { listNotifications, listWatches, markNotificationRead } from "../watchlist/index.ts";
import { isNotificationInbox, isNotificationSettings } from "../../lib/notifications.ts";
import { getSmartNotificationStore, type SmartNotificationStore } from "./port.ts";

const unavailable = () => new WorkspaceError("SMART_NOTIFICATIONS_UNAVAILABLE", "Smart notification preferences are not available yet.", 503);
const invalid = () => new WorkspaceError("INVALID_INPUT", "Invalid notification request.", 400);
const legacyKinds = ["STATUS_CHANGED", "RELEASE_CHANGED", "RELEASE_DUE"] as const;
function keys(x: Record<string, unknown>, expected: string[]) {
  return Object.keys(x).length === expected.length && expected.every(k => Object.hasOwn(x, k));
}
export function notificationMutation(raw: unknown): NotificationMutation {
  const x = obj(raw);
  if (x.action === "read" && keys(x, ["action", "id"])) return { action: "read", id: id(x.id) };
  if (typeof x.enabled !== "boolean" || x.consent !== true) throw invalid();
  if (x.action === "preference" && keys(x, ["action","kind","enabled","consent"]) && isSmartNotificationKind(x.kind))
    return { action: "preference", kind: x.kind, enabled: x.enabled, consent: true };
  if (x.action === "artist" && keys(x, ["action","name","enabled","consent"]) && artistKey(x.name))
    return { action: "artist", name: (x.name as string).normalize("NFC").trim(), enabled: x.enabled, consent: true };
  throw invalid();
}
const noSession = (smartAvailable: boolean): NotificationInbox => ({
  mode: "no_session", smartAvailable, notifications: [], unreadCount: null, unreadCountExact: false, preferences: null, artistFollows: null,
});
/** Passive bell lookup must not create a workspace for anonymous navigation.
 * Cookie possession is not authorization: workspaceRoute verifies the actual
 * owner/session, expiry, origin and quotas before any private read or mutation.
 */
function hasWorkspaceCookie(req: Request) {
  const name = new URL(req.url).protocol === "https:" || process.env.NODE_ENV === "production"
    ? "__Host-eventlink_workspace" : "eventlink_workspace";
  const matching = (req.headers.get("cookie") ?? "").split(";").map(v=>v.trim()).filter(v=>v.startsWith(name+"="));
  return matching.length === 1 && /^[a-f0-9]{64}$/.test(matching[0].slice(name.length+1));
}
// Serialize explicitly: adapter-specific identifiers/owner columns never leave the API.
function publicSettings(settings: NotificationSettingsResult): NotificationSettingsResult {
  if (!isNotificationSettings(settings)) throw unavailable();
  const preferences = Object.fromEntries(SMART_NOTIFICATION_KINDS.map(kind => {
    const {enabled,updatedAt} = settings.preferences[kind];
    return [kind,{enabled,updatedAt}];
  })) as NotificationSettingsResult["preferences"];
  return {preferences,artistFollows:settings.artistFollows.map(({name,enabled,updatedAt})=>({name,enabled,updatedAt}))};
}
function publicNotification(n: InboxNotification): InboxNotification {
  const {id,kind,title,eventId,offerId,watchId,artistName,oldValue,newValue,observedAt,createdAt,readAt,channel,deliveryStatus} = n;
  return {id,kind,title,eventId,offerId,watchId,artistName,oldValue,newValue,observedAt,createdAt,readAt,channel,deliveryStatus,
    evidence:n.evidence.map(({id,url,title,sourceType,retrievedAt,claim,excerpt,limitations})=>({id,url,title,sourceType,retrievedAt,claim,excerpt,limitations}))};
}
type StoreFor = (db: WorkspaceDb) => SmartNotificationStore | null;
export async function notificationInbox(db: WorkspaceDb, ownerId: string, store: SmartNotificationStore | null): Promise<NotificationInbox> {
  if (store) {
    const rows = await store.list(ownerId);
    const inbox: NotificationInbox = {mode:"smart",notifications:rows.notifications,unreadCount:rows.unreadCount,unreadCountExact:true,...publicSettings(rows)};
    if (!isNotificationInbox(inbox)) throw unavailable();
    return {...inbox,notifications:inbox.notifications.map(publicNotification)};
  }
  // Read the existing inbox; no second queue or write path.
  const [rows, watches] = await Promise.all([listNotifications(db, ownerId), listWatches(db, ownerId)]);
  const watchById = new Map(watches.map(w => [w.id, w]));
  const notifications: InboxNotification[] = rows.filter(r => (legacyKinds as readonly string[]).includes(r.kind)).map(r => ({
    ...r, kind: r.kind as NotificationKind, eventId: watchById.get(r.watchId)?.eventId ?? null,
    offerId: watchById.get(r.watchId)?.offerId ?? null, artistName: null,
  }));
  return { mode: "legacy", notifications, unreadCount: notifications.filter(n => n.readAt === null).length,
    unreadCountExact: rows.length < 50, preferences: null, artistFollows: null };
}
export function createNotificationController(storeFor: StoreFor = getSmartNotificationStore, route = workspaceRoute) {
  // Resolve only the configured store adapter, not a session or SQL operation.
  // A disabled/unsupported/unconfigured store must never reach workspaceRoute,
  // which reserves shared quota and may allocate a private owner.
  const configuredStore = (): SmartNotificationStore | null => {
    try { return storeFor(getWorkspaceDb()); }
    catch { return null; }
  };
  return {
    async GET(req: Request) {
      if (new URL(req.url).search) return failure(invalid());
      if (!hasWorkspaceCookie(req)) return success(noSession(!!configuredStore()));
      const response=await route(req, async (db, session) => success(await notificationInbox(db, session.ownerId, storeFor(db)), session),{existingOnly:true});
      return response.status===401 ? success(noSession(!!configuredStore()),{ownerId:"",setCookie:expiredCookie(req)}) : response;
    },
    async PATCH(req: Request) {
      let input:NotificationMutation;
      try {
        guardOrigin(req);
        if (new URL(req.url).search) throw invalid();
        input=notificationMutation(await readJson(req));
      }catch(error){return failure(error);}
      // Legacy read receipts remain available when smart preferences are off.
      const smartStore = input.action === "read" ? null : configuredStore();
      if (input.action !== "read" && !smartStore) return failure(unavailable());
      return route(req, async (db, session) => {
        const now=nowIso();
        if (input.action === "read") {
          const store=storeFor(db);
          const notification = await (store ? store.markRead(session.ownerId, input.id, now) : markNotificationRead(db, session.ownerId, input.id, now));
          if (notification.id !== input.id || !Number.isFinite(Date.parse(notification.readAt))) throw unavailable();
          return success({ notification: { id: notification.id, readAt: notification.readAt } }, session);
        }
        if (!smartStore) throw unavailable();
        const settings = input.action === "preference"
          ? await smartStore.setPreference(session.ownerId, input, now)
          : await smartStore.setArtistFollow(session.ownerId, input, now);
        return success(publicSettings(settings), session);
      },{existingOnly:true});
    },
    // Explicit private workspace start. Does not opt into any alert type.
    async POST(req: Request) {
      try {
        guardOrigin(req);
        const body=obj(await readJson(req));
        if(new URL(req.url).search||!keys(body,["action","consent"])||body.action!=="start"||body.consent!==true)throw invalid();
      }catch(error){return failure(error);}
      const store = configuredStore();
      if (!store) return failure(unavailable());
      return route(req,async(db,session)=>{
        return success(await notificationInbox(db, session.ownerId, store), session);
      });
    },
  };
}
