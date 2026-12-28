import type { Evidence } from "./eventlink.ts";

/** Additive Sprint 4 contract; legacy /api/watchlist remains unchanged. */
export const SMART_NOTIFICATION_KINDS = [
  "ARTIST_CONCERT_NEW", "SALE_UPCOMING", "SALE_OPEN", "PRICE_CHANGED",
  "CONCERT_RESCHEDULED", "CONCERT_POSTPONED", "CONCERT_CANCELLED",
  "TICKET_SOLD_OUT", "TICKET_REOPENED",
] as const;
export type SmartNotificationKind = typeof SMART_NOTIFICATION_KINDS[number];
export type NotificationKind = SmartNotificationKind | "STATUS_CHANGED" | "RELEASE_CHANGED" | "RELEASE_DUE";
export const isSmartNotificationKind = (value: unknown): value is SmartNotificationKind =>
  typeof value === "string" && (SMART_NOTIFICATION_KINDS as readonly string[]).includes(value);
export type NotificationPreference = { enabled: boolean; updatedAt: string | null };
export type NotificationPreferences = Record<SmartNotificationKind, NotificationPreference>;
export type ArtistFollow = { name: string; enabled: boolean; updatedAt: string };
export interface InboxNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  eventId: string | null;
  offerId: string | null;
  watchId: string | null;
  artistName: string | null;
  oldValue: string | null;
  newValue: string;
  observedAt: string;
  createdAt: string;
  readAt: string | null;
  evidence: Evidence[];
  channel: "in_app";
  deliveryStatus: "stored";
}
export type NotificationInbox = {
  notifications: InboxNotification[];
  /** Legacy inbox is capped at 50: count only the returned rows if not exact. */
  unreadCount: number | null;
  unreadCountExact: boolean;
  preferences: NotificationPreferences | null;
  artistFollows: ArtistFollow[] | null;
} & (
  /** Configured smart storage capability; not a session, consent or health check. */
  { mode: "no_session"; smartAvailable: boolean } |
  { mode: "legacy" | "smart"; smartAvailable?: never }
);
export type NotificationMutation =
  | { action: "read"; id: string }
  | { action: "preference"; kind: SmartNotificationKind; enabled: boolean; consent: true }
  | { action: "artist"; name: string; enabled: boolean; consent: true };
export type NotificationReadResult = { notification: { id: string; readAt: string } };
export type NotificationSettingsResult = { preferences: NotificationPreferences; artistFollows: ArtistFollow[] };
export const defaultNotificationPreferences = (): NotificationPreferences =>
  Object.fromEntries(SMART_NOTIFICATION_KINDS.map(kind => [kind, { enabled: false, updatedAt: null }])) as NotificationPreferences;
/** Exact accent-preserving match; not fuzzy title search. No delimiters/controls. */
export function artistKey(name: unknown): string | null {
  if (typeof name !== "string" || !name.trim() || name.length > 120 || /[\u0000-\u001f\u007f;]/u.test(name)) return null;
  return name.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("vi");
}
