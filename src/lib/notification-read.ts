import { isRecord } from "./api.ts";
import type { WatchNotification } from "../contracts/eventlink.ts";

/** Current PATCH contract returns only the identifier and read timestamp, not
 * a complete notification. There is no endpoint for marking unread again. */
export type NotificationReadResponse = {
  notification: { id: string; readAt: string };
};
export const notificationReadPath = "/api/watchlist/notifications";
export const isNotificationReadFor =
  (id: string) =>
  (value: unknown): value is NotificationReadResponse =>
    isRecord(value) &&
    isRecord(value.notification) &&
    value.notification.id === id &&
    typeof value.notification.readAt === "string" &&
    Number.isFinite(Date.parse(value.notification.readAt));

export function applyNotificationRead(
  notifications: WatchNotification[] | undefined,
  response: NotificationReadResponse,
): WatchNotification[] | undefined {
  return notifications?.map((notification) =>
    notification.id === response.notification.id
      ? { ...notification, readAt: response.notification.readAt }
      : notification,
  );
}
