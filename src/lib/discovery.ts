import type { Event, Evidence, TicketOffer, TicketStatus } from "../contracts/eventlink.ts";
import { currentConcertOffer, DETAIL_AGE, isFresh } from "./concerts.ts";
import { safeUrl } from "./format.ts";
import { isDiscoveryVisible } from "./event-lifecycle.ts";

export type SourceState = "verified" | "older" | "unverified";
export type DiscoveryFilters = {
  source: "all" | SourceState;
  ticket: "all" | TicketStatus;
  budget: string;
  sort: "default" | "soon" | "observed" | "price";
};
export const defaultDiscoveryFilters: DiscoveryFilters = { source: "all", ticket: "all", budget: "", sort: "default" };
export const hasLocalFilters = (f: DiscoveryFilters) => f.source !== "all" || f.ticket !== "all" || f.budget !== "";

const authority = (e: Evidence) =>
  ["official_organizer", "authorized_seller"].includes(e.sourceType) && !!safeUrl(e.url)?.startsWith("https://");
const observed = (e: Evidence, now: number) =>
  !!safeUrl(e.url) && isFresh(e.retrievedAt, now, Infinity);
export function latestSource(event: Event, now: number): Evidence | null {
  return event.evidence.filter(e => observed(e, now)).reduce<Evidence | null>((latest, e) =>
    !latest || Date.parse(e.retrievedAt) > Date.parse(latest.retrievedAt) ? e : latest, null);
}
/** Source identity only, not verification of every event field or ticket stock.
 * A listing/snippet or officialUrl alone is insufficient. */
export function eventSourceState(event: Event, now: number, stale = false, observedThrough = now): SourceState {
  const url = safeUrl(event.officialUrl);
  if (!url || event.evidence.some(e => e.claim === "discovery_listing")) return "unverified";
  const identity = event.evidence.filter(e => authority(e) && safeUrl(e.url) === url &&
    e.claim === "event_identity" && e.excerpt?.startsWith("name=" + event.title + "; ") && observed(e, observedThrough));
  return identity.length === 0 ? "unverified"
    : !stale && identity.some(e => isFresh(e.retrievedAt, now, DETAIL_AGE)) ? "verified" : "older";
}
export function discoveryOffers(event: Event, now: number, stale = false, observedThrough = now): TicketOffer[] {
  const evidence = event.evidence.filter(e => observed(e, observedThrough));
  return event.offers.map(o => stale || !isFresh(o.checkedAt, observedThrough, Infinity)
    ? { ...o, priceMin: null, priceMax: null, currency: null, status: "UNKNOWN" }
    : currentConcertOffer(o, evidence, now));
}
function matchesOffer(offer: TicketOffer, f: DiscoveryFilters): boolean {
  if (f.ticket !== "all" && offer.status !== f.ticket) return false;
  // Compare the full known range of one actual VND offer, never FX or unknown=0.
  if (f.budget !== "") {
    const amount = Number(f.budget);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1e9 || offer.currency !== "VND" ||
      offer.priceMin === null || offer.priceMax === null || offer.priceMax > amount) return false;
  }
  return true;
}
export function selectedDiscoveryOffer(event: Event, f: DiscoveryFilters, now: number, stale = false, observedThrough = now): TicketOffer | undefined {
  return discoveryOffers(event, now, stale, observedThrough).find(o => matchesOffer(o, f));
}
function lowestVnd(event: Event, now: number, stale: boolean, observedThrough: number): number {
  return Math.min(Infinity, ...discoveryOffers(event, now, stale, observedThrough)
    .filter(o => o.currency === "VND" && o.priceMin !== null && o.priceMax !== null)
    .map(o => o.priceMin!));
}
export function filterDiscovery<T>(
  items: readonly T[], eventOf: (item: T) => Event, filters: DiscoveryFilters, now: number, stale = false, observedThrough = now,
): T[] {
  const seen = new Set<string>();
  const rows = items.filter(item => {
    const e = eventOf(item);
    if (!isDiscoveryVisible(e,observedThrough) || seen.has(e.id)) return false;
    seen.add(e.id);
    if (filters.source !== "all" && eventSourceState(e, now, stale, observedThrough) !== filters.source) return false;
    if (filters.ticket === "all" && filters.budget === "") return true;
    if (filters.ticket === "UNKNOWN" && filters.budget === "" && e.offers.length === 0) return true;
    return !!selectedDiscoveryOffer(e, filters, now, stale, observedThrough);
  });
  const time = (x: string | null | undefined, fallback: number) => {
    const t = x ? Date.parse(x) : NaN;
    return Number.isFinite(t) ? t : fallback;
  };
  if (filters.sort === "soon") rows.sort((a,b) => time(eventOf(a).startsAt, Infinity) - time(eventOf(b).startsAt, Infinity));
  if (filters.sort === "observed") rows.sort((a,b) => time(latestSource(eventOf(b), observedThrough)?.retrievedAt, -Infinity) - time(latestSource(eventOf(a), observedThrough)?.retrievedAt, -Infinity));
  if (filters.sort === "price") rows.sort((a,b) => lowestVnd(eventOf(a),now,stale,observedThrough)-lowestVnd(eventOf(b),now,stale,observedThrough));
  return rows;
}
