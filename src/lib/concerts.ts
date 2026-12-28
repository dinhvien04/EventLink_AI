// UI-local definitions of the agreed read-only Lead API. Shared contract file
// remains Lead-owned. No runtime fixture catalog or provider calls.
import type {
  Event,
  Evidence,
  TicketOffer,
  TicketStatus,
} from "../contracts/eventlink.ts";
import { TICKET_STATUSES } from "../contracts/eventlink.ts";
import { isRecord } from "./api.ts";
import { safeUrl } from "./format.ts";
import { isEvent, isEvidence } from "./validate.ts";

export type ConcertItem = {
  event: Event;
  artistNames?: string[] | null;
  onSaleAt?: string | null;
  lastSyncedAt: string | null;
};
export type ConcertPage = {
  items: ConcertItem[];
  nextCursor: string | null;
  lastSuccessfulSyncAt: string | null;
};
export type ConcertFilters = {
  keyword: string;
  city: string;
  from: string;
  to: string;
};
export type PriceObservation = {
  observedAt: string;
  priceMin: number | null;
  priceMax: number | null;
  currency: string | null;
  status: TicketStatus;
  evidence: Evidence[];
};
export type ConcertHistory = {
  eventId: string;
  offerId: string;
  observations: PriceObservation[];
};

const isoUtc = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(value) &&
  Number.isFinite(Date.parse(value));
const nullableTime = (value: unknown) => value === null || isoUtc(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const amount = (value: unknown) =>
  value === null ||
  (typeof value === "number" && Number.isFinite(value) && value >= 0);
const validPrices = (min: unknown, max: unknown) =>
  amount(min) &&
  amount(max) &&
  !(typeof min === "number" && typeof max === "number" && max < min);
const validCurrency = (value: unknown) =>
  value === null || (typeof value === "string" && /^[A-Z]{3}$/.test(value));
export const isConcertItem = (value: unknown): value is ConcertItem =>
  isRecord(value) &&
  isEvent(value.event) &&
  value.event.category === "concert" &&
  text(value.event.id) &&
  text(value.event.title) &&
  nullableTime(value.event.startsAt) &&
  nullableTime(value.event.endsAt) &&
  (value.artistNames == null ||
    (Array.isArray(value.artistNames) && value.artistNames.every(text))) &&
  (value.onSaleAt === undefined || nullableTime(value.onSaleAt)) &&
  nullableTime(value.lastSyncedAt);
export const isConcertPage = (value: unknown): value is ConcertPage =>
  isRecord(value) &&
  Array.isArray(value.items) &&
  value.items.length <= 20 &&
  value.items.every(isConcertItem) &&
  new Set(value.items.map((item) => item.event.id)).size ===
    value.items.length &&
  (value.nextCursor === null || text(value.nextCursor)) &&
  nullableTime(value.lastSuccessfulSyncAt);
const isObservation = (value: unknown): value is PriceObservation =>
  isRecord(value) &&
  isoUtc(value.observedAt) &&
  validPrices(value.priceMin, value.priceMax) &&
  validCurrency(value.currency) &&
  typeof value.status === "string" &&
  (TICKET_STATUSES as readonly string[]).includes(value.status) &&
  Array.isArray(value.evidence) &&
  value.evidence.every(isEvidence);
export const isConcertHistoryFor =
  (eventId: string, offerId: string) =>
  (value: unknown): value is ConcertHistory =>
    isRecord(value) &&
    value.eventId === eventId &&
    value.offerId === offerId &&
    Array.isArray(value.observations) &&
    value.observations.length <= 60 &&
    value.observations.every(isObservation) &&
    value.observations.every(
      (o, i, a) =>
        i === 0 || Date.parse(a[i - 1].observedAt) <= Date.parse(o.observedAt),
    );

export function concertPath(
  filters: ConcertFilters,
  cursor: string | null,
  limit: 6 | 20 = 20,
): string {
  const query = new URLSearchParams({ limit: String(limit) });
  for (const [key, value] of Object.entries(filters))
    if (value.trim()) query.set(key, value.trim());
  if (cursor !== null) query.set("cursor", cursor);
  return "/api/concerts?" + query.toString();
}
export const concertHistoryPath = (eventId: string, offerId: string) =>
  "/api/concerts/" +
  encodeURIComponent(eventId) +
  "/history?" +
  new URLSearchParams({ offerId }).toString();

export const STATUS_AGE = 2 * 60_000;
export const DETAIL_AGE = 6 * 60 * 60_000;
export function isFresh(
  value: string | null,
  now: number,
  age: number,
): boolean {
  if (!value || now <= 0) return false;
  const observed = Date.parse(value);
  return Number.isFinite(observed) && observed <= now && now - observed <= age;
}
const trusted = (e: Evidence) =>
  ["official_organizer", "authorized_seller"].includes(e.sourceType) &&
  !!safeUrl(e.url);
export function statusClaimMatches(
  status: TicketStatus,
  claim: string,
): boolean {
  return (
    (claim === "ticket_status" && status !== "UNKNOWN") ||
    (claim === "registration_status" &&
      ["ON_SALE_UNVERIFIED", "SOLD_OUT", "CLOSED_OR_ENDED"].includes(status)) ||
    (claim === "event_closed" && status === "CLOSED_OR_ENDED")
  );
}
export function currentConcertStatus(
  offer: Pick<TicketOffer, "status" | "checkedAt" | "evidenceIds">,
  evidence: Evidence[],
  now: number,
): TicketStatus {
  return isFresh(offer.checkedAt, now, STATUS_AGE) &&
    evidence.some(
      (e) =>
        offer.evidenceIds.includes(e.id) &&
        trusted(e) &&
        isFresh(e.retrievedAt, now, STATUS_AGE) &&
        statusClaimMatches(offer.status, e.claim),
    )
    ? offer.status
    : "UNKNOWN";
}
export function currentConcertOffer(
  offer: TicketOffer,
  evidence: Evidence[],
  now: number,
): TicketOffer {
  const priced =
    validPrices(offer.priceMin, offer.priceMax) &&
    validCurrency(offer.currency) &&
    isFresh(offer.checkedAt, now, DETAIL_AGE) &&
    evidence.some(
      (e) =>
        offer.evidenceIds.includes(e.id) &&
        trusted(e) &&
        isFresh(e.retrievedAt, now, DETAIL_AGE) &&
        ["ticket_offer", "free_admission"].includes(e.claim),
    );
  return {
    ...offer,
    status: currentConcertStatus(offer, evidence, now),
    priceMin: priced ? offer.priceMin : null,
    priceMax: priced ? offer.priceMax : null,
    currency: priced ? offer.currency : null,
  };
}
/** The public detail projection currently exposes bookingUrl but no separate
 * seller confirmation flag. Require exact linked trusted evidence; never
 * infer authority from a host name or unrelated event evidence. */
export function officialSellerUrl(
  offer: TicketOffer,
  evidence: Evidence[],
  now: number,
): string | null {
  const url = safeUrl(offer.bookingUrl);
  return url &&
    evidence.some(
      (e) =>
        offer.evidenceIds.includes(e.id) &&
        trusted(e) &&
        safeUrl(e.url) === url &&
        isFresh(e.retrievedAt, now, DETAIL_AGE),
    )
    ? url
    : null;
}
export function officialConcertUrl(event: Event, now: number): string | null {
  const url = safeUrl(event.officialUrl);
  return url &&
    event.evidence.some(
      (e) =>
        trusted(e) &&
        safeUrl(e.url) === url &&
        isFresh(e.retrievedAt, now, DETAIL_AGE),
    )
    ? url
    : null;
}
export function vietnamDay(value: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  return ["year", "month", "day"]
    .map((type) => parts.find((p) => p.type === type)?.value)
    .join("-");
}
export type AgendaEntry = {
  item: ConcertItem;
  kind: "performance" | "sale";
  at: string | null;
};
export function concertAgenda(items: ConcertItem[]): AgendaEntry[] {
  return items
    .flatMap((item) => [
      { item, kind: "performance" as const, at: item.event.startsAt },
      { item, kind: "sale" as const, at: item.onSaleAt ?? null },
    ])
    .sort(
      (a, b) =>
        (a.at ? Date.parse(a.at) : Infinity) -
        (b.at ? Date.parse(b.at) : Infinity),
    );
}
