import type { Event, Evidence, ConcertTicketObservation } from "../../contracts/eventlink.ts";
import type { ArtistFollow, InboxNotification, NotificationPreferences, NotificationSettingsResult, SmartNotificationKind } from "../../contracts/notifications.ts";
import type { WorkspaceDb } from "../db/client.ts";

/** C supplies this ONLY from persisted, reviewed, direct source observations.
 * occurrenceKey identifies one provider occurrence across event-id changes;
 * never derive it by fuzzy artist/title matching or treat absence as deletion.
 */
export interface ConcertNoticeSnapshot {
  sourceId: string;
  occurrenceKey: string;
  sourceUrl: string;
  direct: boolean;
  complete: boolean;
  observedAt: string;
  firstSeenAt: string;
  event: Event;
  artistNames: string[];
  onSaleAt: string | null;
}
/** Adapt existing ticket history rows. Public history omits sourceId; the
 * durable adapter must keep this provenance rather than guessing it.
 */
export interface NoticeOfferHistory extends ConcertTicketObservation {
  sourceId: string;
  sourceUrl: string;
  occurrenceKey: string;
  direct: boolean;
  complete: boolean;
  eventId: string;
  offerId: string;
  category: string;
}
export interface NotificationCandidate {
  key: string;
  kind: SmartNotificationKind;
  eventId: string;
  previousEventId: string | null;
  offerId: string | null;
  artistName: string | null;
  title: string;
  oldValue: string | null;
  newValue: string;
  observedAt: string;
  evidence: Evidence[];
}
export interface RecipientEligibility {
  expiresAt: string;
  preferences: NotificationPreferences;
  artistFollows: ArtistFollow[];
  watches: {
    eventId: string; offerId: string | null; enabled: boolean;
    notifyStatus: boolean; notifyRelease: boolean; createdAt: string; updatedAt: string;
  }[];
}
/** Agent C implements durable storage. No fallback data store. Every method
 * must enforce owner/session isolation; enqueue and preference writes must
 * recheck active session, erasure, consent, eligibility and key uniqueness
 * atomically. list/markRead cover the existing legacy inbox AND smart rows.
 * Never call an external communication service.
 */
export interface SmartNotificationStore {
  list(ownerId: string): Promise<NotificationSettingsResult & { notifications: InboxNotification[]; unreadCount: number }>;
  markRead(ownerId: string, id: string, now: string): Promise<{ id: string; readAt: string }>;
  setPreference(ownerId: string, input: { kind: SmartNotificationKind; enabled: boolean; consent: true }, now: string): Promise<NotificationSettingsResult>;
  setArtistFollow(ownerId: string, input: { name: string; enabled: boolean; consent: true }, now: string): Promise<NotificationSettingsResult>;
  /** Insert at most one inbox item per eligible owner/key, respecting bounded fanout and retries. */
  enqueueEligible(candidate: NotificationCandidate, now: string, fence?: {token:string;deadlineAt?:number}): Promise<number>;
}
/** Server composition binding only. C must wire a durable factory in the
 * runtime's composition root; absence deliberately exposes legacy-only mode.
 * No runtime registration from request/model data, no in-memory preferences.
 */
type StoreFactory = (db: WorkspaceDb) => SmartNotificationStore | null;
let durableFactory: StoreFactory | undefined;
export function configureSmartNotificationStore(factory: StoreFactory): void {
  durableFactory = factory;
}
export const getSmartNotificationStore = (db: WorkspaceDb) => durableFactory?.(db) ?? null;
