import { artistKey, isSmartNotificationKind, SMART_NOTIFICATION_KINDS, type NotificationInbox, type NotificationSettingsResult, type InboxNotification } from "../contracts/notifications.ts";
import { isRecord } from "./api.ts";

export const notificationPath = "/api/notifications";
export const inboxChangedEvent = "eventlink:inbox-changed";
export const inboxReadEvent = "eventlink:inbox-read";
const string = (x: unknown): x is string => typeof x === "string";
const nullable = (x: unknown) => x === null || string(x);
const timestamp = (x: unknown): x is string => string(x) && Number.isFinite(Date.parse(x));
const maybeTimestamp = (x: unknown) => x === null || timestamp(x);
const evidence = (x: unknown) => isRecord(x) && [x.id,x.url,x.title,x.claim].every(string) &&
  timestamp(x.retrievedAt) && ["official_organizer","authorized_seller","secondary","unknown"].includes(String(x.sourceType)) &&
  nullable(x.excerpt) && nullable(x.limitations);
function notification(x: unknown): x is InboxNotification {
  return isRecord(x) && string(x.id) && string(x.title) &&
    (isSmartNotificationKind(x.kind) || ["STATUS_CHANGED","RELEASE_CHANGED","RELEASE_DUE"].includes(String(x.kind))) &&
    [x.eventId,x.offerId,x.watchId,x.artistName,x.oldValue].every(nullable) && string(x.newValue) &&
    timestamp(x.observedAt) && timestamp(x.createdAt) && maybeTimestamp(x.readAt) &&
    x.channel === "in_app" && x.deliveryStatus === "stored" &&
    Array.isArray(x.evidence) && x.evidence.length <= 40 && x.evidence.every(evidence);
}
export function isNotificationSettings(x: unknown): x is NotificationSettingsResult {
  if (!isRecord(x) || !isRecord(x.preferences) || Object.keys(x.preferences).length !== SMART_NOTIFICATION_KINDS.length ||
      !Array.isArray(x.artistFollows) || x.artistFollows.length > 30) return false;
  const preferences = x.preferences;
  if (!SMART_NOTIFICATION_KINDS.every(kind => {
    const p = preferences[kind];
    return isRecord(p) && typeof p.enabled === "boolean" && maybeTimestamp(p.updatedAt) && (!p.enabled || timestamp(p.updatedAt));
  })) return false;
  const names = new Set<string>();
  return x.artistFollows.every(f => {
    if (!isRecord(f) || typeof f.enabled !== "boolean" || !timestamp(f.updatedAt)) return false;
    const key = artistKey(f.name);
    if (!key || names.has(key)) return false;
    names.add(key); return true;
  });
}
export function isNotificationInbox(x: unknown): x is NotificationInbox {
  if (!isRecord(x) || !["no_session","legacy","smart"].includes(String(x.mode)) || !Array.isArray(x.notifications) ||
      x.notifications.length > 50 || !x.notifications.every(notification) ||
      new Set(x.notifications.map(n => n.id)).size !== x.notifications.length ||
      typeof x.unreadCountExact !== "boolean") return false;
  if (x.mode === "no_session") return typeof x.smartAvailable === "boolean" && x.notifications.length === 0 && x.unreadCount === null && !x.unreadCountExact &&
    x.preferences === null && x.artistFollows === null;
  if (Object.hasOwn(x,"smartAvailable") || typeof x.unreadCount !== "number" || !Number.isSafeInteger(x.unreadCount) || x.unreadCount < x.notifications.filter(n=>n.readAt===null).length) return false;
  if (x.mode === "legacy") return x.preferences === null && x.artistFollows === null &&
    x.unreadCount === x.notifications.filter(n=>n.readAt===null).length && (!x.unreadCountExact || x.notifications.length < 50);
  return x.unreadCountExact && isNotificationSettings(x);
}
export function readReceipt(event: Event): { id: string; readAt: string } | null {
  if (!(event instanceof CustomEvent)) return null;
  const receipt: unknown = event.detail;
  return isRecord(receipt) && string(receipt.id) && timestamp(receipt.readAt) ? {id:receipt.id,readAt:receipt.readAt} : null;
}
export function applyInboxRead(inbox: NotificationInbox, receipt: { id: string; readAt: string }): NotificationInbox {
  const wasUnread = inbox.notifications.some(n => n.id === receipt.id && n.readAt === null);
  if (!wasUnread || !timestamp(receipt.readAt)) return inbox;
  return { ...inbox, unreadCount: inbox.unreadCount === null ? null : Math.max(0,inbox.unreadCount-1),
    notifications: inbox.notifications.map(n=>n.id===receipt.id?{...n,readAt:receipt.readAt}:n) };
}
