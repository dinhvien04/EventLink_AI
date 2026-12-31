/**
 * EventLink AI v1 shared JSON contracts. See PROJECT_PLAN.md §9.
 * Keep breaking changes coordinated with the lead. ISO timestamps are UTC;
 * missing or unverified factual values are null, never fabricated.
 */
export type Locale = "vi" | "en";
export type ISODateTime = string;
export type Currency = string;
export const TICKET_STATUSES = [
  "AVAILABLE_VERIFIED", "ON_SALE_UNVERIFIED", "UPCOMING_RELEASE",
  "SOLD_OUT", "CLOSED_OR_ENDED", "UNKNOWN",
] as const;
export type TicketStatus = typeof TICKET_STATUSES[number];
export type SourceType = "official_organizer" | "authorized_seller" | "secondary" | "unknown";
export type SeatingType = "standing" | "seated" | "unknown";
export type EvidenceBasis = "verified" | "estimated" | "user_recorded" | "unknown";
export interface Evidence {
  id: string;
  url: string;
  title: string;
  sourceType: SourceType;
  retrievedAt: ISODateTime;
  claim: string;
  excerpt: string | null;
  limitations: string | null;
}
export interface AccessibilityInfo {
  status: "verified" | "unknown";
  details: string | null;
  evidenceIds: string[];
}
export interface TicketOffer {
  id: string;
  category: string;
  seatingType: SeatingType;
  priceMin: number | null;
  priceMax: number | null;
  currency: Currency | null;
  status: TicketStatus;
  bookingUrl: string | null;
  checkedAt: ISODateTime | null;
  evidenceIds: string[];
  explanation?: string | null;
}
export interface Event {
  id: string;
  title: string;
  category: string;
  organizer: string | null;
  startsAt: ISODateTime | null;
  endsAt: ISODateTime | null;
  timezone: string | null;
  venue: string | null;
  city: string | null;
  country: string | null;
  officialUrl: string | null;
  offers: TicketOffer[];
  accessibility: AccessibilityInfo;
  evidence: Evidence[];
  registrationConditions?: string | null;
  description?: string | null;
}
export type EventCategory = "education" | "career" | "community" | "culture" | "exhibition" | "sports" | "concert" | "esports" | "other";
export interface SearchEventsRequest {
  keyword?: string;
  city?: string;
  dateFrom?: string;
  dateTo?: string;
  categories?: EventCategory[];
  maxBudget?: number;
  freeOnly?: boolean;
  locale: Locale;
  accessibilityPreferences?: string[];
}
export interface Freshness {
  checkedAt: ISODateTime | null;
  stale: boolean;
}
/** Optional additive confirmation from a successful server catalog write.
 * Omitted means unknown; an empty list means no IDs confirmed by this response. */
export interface CatalogPersistence { persistedEventIds?: string[] }
export interface EventDetailResponse { event: Event }
/** Unread/insufficiently supported search result, never a catalog event or ticket assertion. */
export interface DiscoveryLead {
  url: string;
  title: string;
  snippet: string;
  retrievedAt: ISODateTime;
  sourceStatus: "UNVERIFIED";
}
export interface SearchEventsResponse extends CatalogPersistence {
  discoveryLeads?: DiscoveryLead[];
  searchSource?: "catalog" | "live";
  events: Event[];
  evidence: Evidence[];
  warnings: string[];
  freshness: Freshness;
}
/** Public schedule identity. Existing event IDs remain performance IDs. */
export interface CatalogSession {
  id: string;
  programId: string;
  venueId: string | null;
  artists: {id:string; name:string}[];
}
export interface CatalogSearchResponse extends SearchEventsResponse {
  nextCursor: string | null;
  events: (Event & {session?: CatalogSession})[];
}
/** Persisted concert feed; source metadata may be unknown. */
export interface ConcertItem { event: Event; artistNames: string[]; onSaleAt: ISODateTime | null; lastSyncedAt: ISODateTime | null }
export interface ConcertCatalogResponse { items: ConcertItem[]; nextCursor: string | null; lastSuccessfulSyncAt: ISODateTime | null }
export interface ConcertTicketObservation { observedAt: ISODateTime; priceMin: number | null; priceMax: number | null; currency: Currency | null; status: TicketStatus; evidence: Evidence[] }
export interface ConcertHistoryResponse { eventId: string; offerId: string; observations: ConcertTicketObservation[] }
export interface VerifyTicketRequest {
  eventId?: string;
  officialUrl?: string;
  offerId?: string;
}
export interface VerifyTicketResponse {
  status: TicketStatus;
  evidence: Evidence[];
  checkedAt: ISODateTime | null;
  warnings: string[];
  offerId?: string | null;
  explanation?: string | null;
}
export interface ChatMessage { role: "user" | "assistant"; content: string }
export interface ToolTrace {
  name: string;
  status: "completed" | "failed" | "skipped";
  detail: string | null;
}
export interface SuggestedAction {
  type: "view_event" | "watch_event" | "plan_trip" | "search";
  label: string;
  eventId?: string | null;
  keyword?: string | null;
}
export interface AssistantRequest {
  message: string;
  history: ChatMessage[];
  locale?: Locale;
  constraints?: SearchEventsRequest;
}
export interface AssistantResponse extends CatalogPersistence {
  answer: string;
  events: Event[];
  evidence: Evidence[];
  toolTrace: ToolTrace[];
  suggestedActions: SuggestedAction[];
  warnings: string[];
}
export type TravelMode = "walking" | "bicycle" | "public_transport" | "motorbike" | "car" | "other";
export interface CostInput {
  label: string;
  amount: number | null;
  basis: EvidenceBasis;
  evidenceIds?: string[];
}
export interface PlannerRequest {
  eventId?: string;
  offerId?: string;
  budget: number | null;
  currency: Currency;
  travelMode: TravelMode;
  costs: CostInput[];
  travelMinutes: number | null;
  accessConstraints?: string[];
  locale?: Locale;
}
export interface PlanItem extends CostInput {
  evidenceIds: string[];
}
export interface PlanComparison {
  label: string;
  amount: number | null;
  travelMinutes: number | null;
  basis: EvidenceBasis;
}
export interface PlannerResponse {
  id?: string;
  items: PlanItem[];
  total: number | null;
  partialTotal: number | null;
  unknowns: string[];
  remainingBudget: number | null;
  travelMinutes: number | null;
  currency: Currency;
  comparisons: PlanComparison[];
  evidence: Evidence[];
  warnings: string[];
}
export interface WatchRecord {
  id: string;
  eventId: string;
  eventTitle: string;
  enabled: boolean;
  lastCheckedAt: ISODateTime | null;
  nextCheckAt: ISODateTime | null;
  status: TicketStatus;
  changes: string[];
  evidence: Evidence[];
}
export interface WatchNotification {
  id: string;
  watchId: string;
  title: string;
  kind: string;
  oldValue: string | null;
  newValue: string;
  observedAt: ISODateTime;
  createdAt: ISODateTime;
  readAt: ISODateTime | null;
  evidence: Evidence[];
  channel: "in_app";
  deliveryStatus: "stored";
}
export interface WatchlistResponse { watches: WatchRecord[]; notifications?: WatchNotification[] }
export interface CreateWatchRequest {
  eventId: string;
  consent: true;
}
export interface CreateWatchResponse { watch: WatchRecord }
export interface DeleteResponse { id: string; deleted: boolean }
export type ImpactBasis = "estimated" | "user_recorded" | "unknown";
export interface ImpactMeasurement {
  cost: number | null;
  minutes: number | null;
  label: string;
}
export interface ImpactInput {
  planId?: string;
  currency: Currency;
  baseline: ImpactMeasurement;
  comparison: ImpactMeasurement;
  basis: ImpactBasis;
}
export interface ImpactRecord extends ImpactInput {
  id: string;
  recordedAt: ISODateTime;
  costDifference: number | null;
  timeDifference: number | null;
  caveats: string[];
}
export interface ImpactListResponse { records: ImpactRecord[] }
export interface ImpactResponse { record: ImpactRecord }
export type ApiErrorCode = "BAD_REQUEST" | "UNAUTHORIZED" | "FORBIDDEN" |
  "NOT_FOUND" | "RATE_LIMITED" | "QUOTA_EXCEEDED" | "SERVICE_UNAVAILABLE" |
  "TIMEOUT" | "CONFLICT" | "INTERNAL_ERROR" | "INVALID_RESPONSE";
export interface ApiError { code: ApiErrorCode | string; message: string }
export interface ApiSuccess<T> { ok: true; data: T }
export interface ApiFailure { ok: false; error: ApiError }
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const API_PATHS = {
  search: "/api/events/search",
  verify: "/api/events/verify",
  assistant: "/api/assistant",
  planner: "/api/planner",
  watchlist: "/api/watchlist",
  impact: "/api/impact",
} as const;

/** Canonical cold-start catalog lookup; always encode the public ID as one segment. */
export const eventDetailPath = (id: string): string => "/api/events/" + encodeURIComponent(id);
