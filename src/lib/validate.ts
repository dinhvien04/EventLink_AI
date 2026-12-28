import type {
  AssistantResponse,
  Evidence,
  Event,
  EventDetailResponse,
  ImpactListResponse,
  ImpactResponse,
  PlannerResponse,
  SearchEventsResponse,
  TicketOffer,
  VerifyTicketResponse,
  WatchRecord,
  WatchNotification,
  WatchlistResponse,
  CreateWatchResponse,
  DeleteResponse,
} from "../contracts/eventlink.ts";
import { TICKET_STATUSES } from "../contracts/eventlink.ts";
import { isRecord } from "./api.ts";
const str = (x: unknown): x is string => typeof x === "string";
const nullableString = (x: unknown) => x === null || str(x);
const optionalNullableString = (x: unknown) =>
  x === undefined || nullableString(x);
const nullableNumber = (x: unknown) =>
  x === null || (typeof x === "number" && Number.isFinite(x));
const strings = (x: unknown) => Array.isArray(x) && x.every(str);
const status = (x: unknown) =>
  typeof x === "string" && (TICKET_STATUSES as readonly string[]).includes(x);
const evidence = (x: unknown): x is Evidence =>
  isRecord(x) &&
  str(x.id) &&
  str(x.url) &&
  str(x.title) &&
  str(x.claim) &&
  str(x.retrievedAt) &&
  ["official_organizer", "authorized_seller", "secondary", "unknown"].includes(
    String(x.sourceType),
  ) &&
  nullableString(x.excerpt) &&
  nullableString(x.limitations);
const offer = (x: unknown): x is TicketOffer =>
  isRecord(x) &&
  str(x.id) &&
  str(x.category) &&
  ["standing", "seated", "unknown"].includes(String(x.seatingType)) &&
  status(x.status) &&
  nullableNumber(x.priceMin) &&
  nullableNumber(x.priceMax) &&
  nullableString(x.currency) &&
  nullableString(x.bookingUrl) &&
  nullableString(x.checkedAt) &&
  strings(x.evidenceIds) &&
  optionalNullableString(x.explanation);
export const isEvent = (x: unknown): x is Event =>
  isRecord(x) &&
  str(x.id) &&
  str(x.title) &&
  str(x.category) &&
  [
    x.organizer,
    x.startsAt,
    x.endsAt,
    x.timezone,
    x.venue,
    x.city,
    x.country,
    x.officialUrl,
  ].every(nullableString) &&
  Array.isArray(x.offers) &&
  x.offers.every(offer) &&
  Array.isArray(x.evidence) &&
  x.evidence.every(evidence) &&
  isRecord(x.accessibility) &&
  ["verified", "unknown"].includes(String(x.accessibility.status)) &&
  nullableString(x.accessibility.details) &&
  strings(x.accessibility.evidenceIds) &&
  optionalNullableString(x.description) &&
  optionalNullableString(x.registrationConditions);
export const isEventDetail = (x: unknown): x is EventDetailResponse =>
  isRecord(x) && isEvent(x.event);
export const isEventDetailFor =
  (id: string) =>
  (x: unknown): x is EventDetailResponse =>
    isEventDetail(x) && x.event.id === id;
const persistenceIds = (x: unknown) => x === undefined || strings(x);
const evidences = (x: unknown) => Array.isArray(x) && x.every(evidence);
const events = (x: unknown) => Array.isArray(x) && x.every(isEvent);
export const isSearch = (x: unknown): x is SearchEventsResponse =>
  isRecord(x) &&
  events(x.events) &&
  (x.searchSource === undefined || x.searchSource === "catalog" || x.searchSource === "live") &&
  (x.discoveryLeads === undefined || (Array.isArray(x.discoveryLeads) && x.discoveryLeads.length <= 5 &&
    x.discoveryLeads.every(lead => isRecord(lead) && str(lead.url) && str(lead.title) && str(lead.snippet) &&
      str(lead.retrievedAt) && lead.sourceStatus === "UNVERIFIED"))) &&
  persistenceIds(x.persistedEventIds) &&
  evidences(x.evidence) &&
  strings(x.warnings) &&
  isRecord(x.freshness) &&
  typeof x.freshness.stale === "boolean" &&
  nullableString(x.freshness.checkedAt);
export const isVerification = (x: unknown): x is VerifyTicketResponse =>
  isRecord(x) &&
  status(x.status) &&
  evidences(x.evidence) &&
  nullableString(x.checkedAt) &&
  strings(x.warnings) &&
  optionalNullableString(x.explanation) &&
  optionalNullableString(x.offerId);
export const isAssistant = (x: unknown): x is AssistantResponse =>
  isRecord(x) &&
  str(x.answer) &&
  events(x.events) &&
  persistenceIds(x.persistedEventIds) &&
  evidences(x.evidence) &&
  strings(x.warnings) &&
  Array.isArray(x.toolTrace) &&
  x.toolTrace.every(
    (v) =>
      isRecord(v) &&
      str(v.name) &&
      ["completed", "failed", "skipped"].includes(String(v.status)) &&
      nullableString(v.detail),
  ) &&
  Array.isArray(x.suggestedActions) &&
  x.suggestedActions.every(
    (v) =>
      isRecord(v) &&
      ["view_event", "watch_event", "plan_trip", "search"].includes(
        String(v.type),
      ) &&
      str(v.label) &&
      optionalNullableString(v.eventId) &&
      optionalNullableString(v.keyword),
  );
const watch = (x: unknown): x is WatchRecord =>
  isRecord(x) &&
  str(x.id) &&
  str(x.eventId) &&
  str(x.eventTitle) &&
  typeof x.enabled === "boolean" &&
  nullableString(x.lastCheckedAt) &&
  nullableString(x.nextCheckAt) &&
  status(x.status) &&
  strings(x.changes) &&
  evidences(x.evidence);
const notification = (x: unknown): x is WatchNotification =>
  isRecord(x) &&
  str(x.id) &&
  str(x.watchId) &&
  str(x.title) &&
  str(x.kind) &&
  nullableString(x.oldValue) &&
  str(x.newValue) &&
  str(x.observedAt) &&
  str(x.createdAt) &&
  nullableString(x.readAt) &&
  evidences(x.evidence) &&
  x.channel === "in_app" &&
  x.deliveryStatus === "stored";
export const isWatchlist = (x: unknown): x is WatchlistResponse =>
  isRecord(x) &&
  Array.isArray(x.watches) &&
  x.watches.every(watch) &&
  (x.notifications === undefined ||
    (Array.isArray(x.notifications) && x.notifications.every(notification)));
export const isWatchResponse = (x: unknown): x is CreateWatchResponse =>
  isRecord(x) && watch(x.watch);
export const isDeletion = (x: unknown): x is DeleteResponse =>
  isRecord(x) && str(x.id) && typeof x.deleted === "boolean";
export const isPlanner = (x: unknown): x is PlannerResponse =>
  isRecord(x) &&
  str(x.currency) &&
  [x.total, x.partialTotal, x.remainingBudget, x.travelMinutes].every(
    nullableNumber,
  ) &&
  strings(x.unknowns) &&
  strings(x.warnings) &&
  evidences(x.evidence) &&
  Array.isArray(x.items) &&
  x.items.every(
    (v) =>
      isRecord(v) &&
      str(v.label) &&
      nullableNumber(v.amount) &&
      str(v.basis) &&
      strings(v.evidenceIds),
  ) &&
  Array.isArray(x.comparisons) &&
  x.comparisons.every(
    (v) =>
      isRecord(v) &&
      str(v.label) &&
      nullableNumber(v.amount) &&
      nullableNumber(v.travelMinutes) &&
      str(v.basis),
  );
const measurement = (x: unknown) =>
  isRecord(x) &&
  str(x.label) &&
  nullableNumber(x.cost) &&
  nullableNumber(x.minutes);
const impact = (x: unknown) =>
  isRecord(x) &&
  str(x.id) &&
  str(x.currency) &&
  str(x.recordedAt) &&
  ["estimated", "user_recorded", "unknown"].includes(String(x.basis)) &&
  measurement(x.baseline) &&
  measurement(x.comparison) &&
  nullableNumber(x.costDifference) &&
  nullableNumber(x.timeDifference) &&
  strings(x.caveats);
export const isImpactList = (x: unknown): x is ImpactListResponse =>
  isRecord(x) && Array.isArray(x.records) && x.records.every(impact);
export const isImpactResponse = (x: unknown): x is ImpactResponse =>
  isRecord(x) && impact(x.record);

export { evidence as isEvidence };
