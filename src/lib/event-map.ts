import type { CatalogSearchResponse, Event } from "../contracts/eventlink.ts";
import { isRecord, apiRequest, jsonBody } from "./api.ts";
import { isSearch } from "./validate.ts";
import { safeUrl } from "./format.ts";
import { DETAIL_AGE } from "./concerts.ts";
import { discoveryOffers } from "./discovery.ts";
import { matchesCatalogLocation } from "./catalog-location.ts";
import { isDiscoveryVisible } from "./event-lifecycle.ts";

export type Position = { latitude: number; longitude: number };
export type VenuePoint = Position & { sourceUrl: string; verifiedAt: string };
// Agent C's additive /api/catalog/map projection. An ordinary listing needs no point.
export type MapEvent = Event & {
  location?: (VenuePoint & { distanceKm?: number | null }) | null;
  area?: string | null;
};

export function venuePoint(event: MapEvent, now: number): VenuePoint | null {
  const raw: unknown = event.location;
  if (
    !isRecord(raw) ||
    typeof raw.verifiedAt !== "string" ||
    !(Date.parse(raw.verifiedAt) <= now)
  )
    return null;
  const { latitude, longitude } = raw;
  const sourceUrl = safeUrl(raw.sourceUrl);
  // Coarse regional sanity bounds only, not a geocoder or proof of jurisdiction.
  if (
    !sourceUrl?.startsWith("https://") ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !(latitude >= 6 && latitude <= 24 && longitude >= 101 && longitude <= 118)
  )
    return null;
  return { latitude, longitude, sourceUrl, verifiedAt: raw.verifiedAt };
}

export function directions(point: Position) {
  return (
    "https://www.google.com/maps/dir/?" +
    new URLSearchParams({
      api: "1",
      destination: point.latitude + "," + point.longitude,
    })
  );
}
export function distanceKm(a: Position, b: Position) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * r) / 2) ** 2 +
    Math.cos(a.latitude * r) *
      Math.cos(b.latitude * r) *
      Math.sin(((b.longitude - a.longitude) * r) / 2) ** 2;
  return 12742.0176 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function scheduleState(event: Event, now: number) {
  const states = new Set<string>();
  for (const e of event.evidence) {
    if (
      !["event_lifecycle", "event_closed"].includes(e.claim) ||
      !["official_organizer", "authorized_seller"].includes(e.sourceType) ||
      !safeUrl(e.url)?.startsWith("https://") ||
      safeUrl(e.url) !== safeUrl(event.officialUrl) ||
      !(Date.parse(e.retrievedAt) <= now)
    )
      continue;
    const state =
      /^eventStatus=(?:https?:\/\/schema\.org\/)?(Event[A-Za-z]+)(?:; endDate=[^;]+)?$/.exec(
        e.excerpt ?? "",
      )?.[1];
    if (state) states.add(state);
  }
  if (states.size === 1 && states.has("EventCancelled")) return "cancelled";
  if (states.size === 1 && states.has("EventPostponed")) return "postponed";
  if (!isDiscoveryVisible(event, now))
    return event.endsAt && Number.isFinite(Date.parse(event.endsAt))
      ? "ended"
      : "past";
  return null;
}

export const defaults = { search: "", category: "", date: "", budget: "" };
export type Filters = typeof defaults;
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\b(hcmc?|sai gon|saigon)\b/g, "ho chi minh")
    .replaceAll(" ", "");

export function mapRows(
  events: Event[],
  filters: Filters,
  now: number,
  origin?: Position,
  radius = 10,
) {
  const seen = new Set<string>();
  const query = norm(filters.search);
  const rows = events.flatMap((event: MapEvent) => {
    if (
      seen.has(event.id) ||
      scheduleState(event, now) ||
      (filters.category && event.category !== filters.category)
    )
      return [];
    if (
      query &&
      !matchesCatalogLocation(filters.search, event.city, event.country) &&
      ![event.venue, event.city, event.title, event.area].some(
        (s) => typeof s === "string" && norm(s).includes(query),
      )
    )
      return [];
    if (filters.date) {
      const start = Date.parse(filters.date + "T00:00:00+07:00");
      const at = Date.parse(event.startsAt ?? "");
      const end = Date.parse(event.endsAt ?? "");
      if (!(at < start + 86400000 && (at >= start || end > start))) return [];
    }
    const point = venuePoint(event, now);
    const distance = point && origin ? distanceKm(origin, point) : null;
    if (origin && (distance === null || distance > radius)) return [];
    const offer = discoveryOffers(event, now).find(
      (o) =>
        o.priceMin !== null &&
        o.priceMax !== null &&
        o.currency === "VND" &&
        (filters.budget === "" || o.priceMax <= Number(filters.budget)) &&
        !["CLOSED_OR_ENDED", "SOLD_OUT"].includes(o.status) &&
        event.evidence.some(
          (e) =>
            o.evidenceIds.includes(e.id) &&
            safeUrl(e.url)?.startsWith("https://") &&
            ["authorized_seller", "official_organizer"].includes(
              e.sourceType,
            ) &&
            (e.claim === "ticket_offer" ||
              (e.claim === "free_admission" && o.priceMax === 0)) &&
            Date.parse(e.retrievedAt) <= now &&
            now - Date.parse(e.retrievedAt) <= DETAIL_AGE,
        ),
    );
    if (filters.budget !== "" && !offer) return [];
    seen.add(event.id);
    return [{ event, point, distance, offer }];
  });
  return origin ? rows.sort((a, b) => a.distance! - b.distance!) : rows;
}
export type MapRow = ReturnType<typeof mapRows>[number];

export function groupPoints<T extends { x: number; y: number }>(points: T[]) {
  // Index only anchors. Check neighbouring cells in screen space and keep
  // the original first-match order even when two clusters overlap.
  const size = 46;
  const groups: T[][] = [];
  const cells = new Map<string, number[]>();
  for (const p of points) {
    const x = Math.floor(p.x / size),
      y = Math.floor(p.y / size);
    let match = groups.length;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of cells.get([x + dx, y + dy].join(",")) ?? []) {
          const anchor = groups[i][0];
          if (i < match && Math.hypot(anchor.x - p.x, anchor.y - p.y) < size)
            match = i;
        }
      }
    }
    if (match === groups.length) {
      const key = [x, y].join(",");
      cells.set(key, [...(cells.get(key) ?? []), match]);
      groups.push([]);
    }
    groups[match].push(p);
  }
  return groups;
}

function validPage(v: unknown): v is CatalogSearchResponse {
  return (
    isSearch(v) &&
    v.events.length <= 20 &&
    "nextCursor" in v &&
    (v.nextCursor === null ||
      (typeof v.nextCursor === "string" && /^[\w-]{1,400}$/.test(v.nextCursor)))
  );
}
export function catalogPage(params: URLSearchParams, signal: AbortSignal) {
  const q = new URLSearchParams(params);
  q.set("limit", "20");
  return apiRequest("/api/catalog/events?" + q, validPage, { signal }, 8000);
}

// The same fixed public bounding box is used even in Near Me mode.
// Distances and radius never leave the component.
export function mappedPage(
  signal: AbortSignal,
  cursor?: string,
  city?: string,
) {
  return apiRequest(
    "/api/catalog/map",
    validPage,
    {
      ...jsonBody({
        bbox: [101, 6, 118, 24],
        limit: 20,
        cursor,
        ...(city && { filters: { city } }),
      }),
      signal,
    },
    6000,
  );
}
export function mergeSchedules(events: Event[], mapped: MapEvent[]) {
  const rows = new Map(events.map((e) => [e.id, e]));
  for (const e of mapped) {
    const base = rows.get(e.id);
    if (!base) rows.set(e.id, e);
    else if (
      base.city === e.city &&
      base.venue === e.venue &&
      base.startsAt === e.startsAt
    )
      rows.set(e.id, { ...base, location: e.location } as MapEvent);
  }
  return [...rows.values()];
}

// Only public catalog data and manual filters belong in the list return point.
export type MapSnapshot = {
  filters: Filters;
  events: Event[];
  mapped: MapEvent[];
  mapCursor: string | null;
  cursor: string | null;
  persisted: string[];
  selected?: string;
  view?: { lat: number; lng: number; zoom: number };
  scroll: number;
  expanded: boolean;
};
