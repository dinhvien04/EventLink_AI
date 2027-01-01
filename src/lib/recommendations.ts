import { ASSISTANT_CLIENT_MS, ASSISTANT_CATALOG_MS, searchIssue } from "./assistant-search.ts";
import { foldCatalog as fold, matchesCatalogLocation } from "./catalog-location.ts";
import {
  API_PATHS,
  type CatalogSearchResponse,
  type Event,
  type TicketOffer,
  type Locale,
  type SearchEventsRequest,
} from "../contracts/eventlink.ts";
import { normalizeWords } from "./concierge.ts";
import { apiRequest, jsonBody } from "./api.ts";
import { isAssistant, isSearch } from "./validate.ts";
import { constraints, vietnamDate, type Preferences } from "./preferences.ts";
import { discoveryOffers } from "./discovery.ts";
import { DETAIL_AGE, isFresh } from "./concerts.ts";
import { safeUrl } from "./format.ts";
import { isDiscoveryVisible } from "./event-lifecycle.ts";

type Candidate = {
  event: Event;
  persisted: boolean;
  origin: "assistant" | "catalog";
};
function match(
  candidate: Candidate,
  p: Preferences,
  query: SearchEventsRequest,
  now: number,
  compare = false,
  tier?: (offer: TicketOffer) => boolean,
) {
  const { event } = candidate;
  const instant = (s: string) =>
    /T.*(?:Z|[+-]\d\d:\d\d)$/.test(s) && Number.isFinite(Date.parse(s));
  if (
    !/^[\w-]{1,128}$/.test(event.id) ||
    !event.title.trim() ||
    /\b(cancelled|canceled|da huy|huy show|tam hoan|postponed)\b/.test(
      normalizeWords(event.title),
    ) ||
    event.evidence.some(
      (e) =>
        e.claim === "event_lifecycle" &&
        /\b(cancelled|canceled|postponed|da huy|tam hoan)\b/.test(
          normalizeWords(e.excerpt ?? ""),
        ),
    ) ||
    !event.startsAt ||
    !instant(event.startsAt) ||
    !isDiscoveryVisible(event, now)
  )
    return;
  const start = Date.parse(event.startsAt);
  if (
    event.endsAt &&
    (!instant(event.endsAt) || Date.parse(event.endsAt) < start)
  )
    return;
  const date = vietnamDate(start);
  if (
    (query.keyword === "công nghệ" &&
      !/\b(cong nghe|tech|technology)\b/.test(
        normalizeWords([event.title, event.category].join(" ")),
      )) ||
    (query.dateFrom && date < query.dateFrom) ||
    (query.dateTo && date > query.dateTo) ||
    (p.time === "evening" &&
      new Date(start + 7 * 3600000).getUTCHours() < 18) ||
    (query.categories && !query.categories.some((c) => c === event.category)) ||
    (query.city && !matchesCatalogLocation(query.city, event.city, event.country))
  )
    return;

  const evidence = event.evidence.filter(
    (e) =>
      safeUrl(e.url)?.startsWith("https://") &&
      isFresh(e.retrievedAt, now, Infinity),
  );
  const source =
    evidence.find((e) => e.claim === "event_identity") ??
    evidence.find((e) =>
      ["event_discovery", "discovery_listing"].includes(e.claim),
    );
  if (!source) return;

  // Access preferences stay on this device. A reference to wheelchairs may
  // describe a restriction, so show the actual detail, never assert access.
  const access = event.accessibility;
  const trusted = evidence.filter(
    (e) =>
      ["official_organizer", "authorized_seller"].includes(e.sourceType) &&
      isFresh(e.retrievedAt, now, DETAIL_AGE),
  );
  const accessSource = trusted.find(
    (e) => e.claim === "accessibility" && access.evidenceIds.includes(e.id),
  );
  if (
    p.access !== "any" &&
    (!accessSource ||
      access.status !== "verified" ||
      !access.details?.trim() ||
      (p.access === "wheelchair" &&
        !/\b(wheelchair|xe lan)\b/.test(fold(access.details))))
  )
    return;

  // Match a single complete, recently sourced price range. No inference of stock.
  const offers = discoveryOffers({ ...event, evidence: trusted }, now);
  if (
    offers.length &&
    offers.every((o) => ["SOLD_OUT", "CLOSED_OR_ENDED"].includes(o.status))
  )
    return;
  const priceEvidence = (o: (typeof offers)[number]) =>
    trusted.find(
      (e) =>
        o.evidenceIds.includes(e.id) &&
        (e.claim === "ticket_offer" ||
          (o.priceMax === 0 && e.claim === "free_admission")),
    );
  // Test price and tier on the same sanitized offer before limiting the list.
  const eligible = offers.filter((o) => {
    if (tier && !tier(o)) return false;
    if (
      ["SOLD_OUT", "CLOSED_OR_ENDED"].includes(o.status) ||
      o.priceMin === null ||
      o.priceMax === null ||
      !o.currency ||
      (p.admission === "paid" && o.priceMin <= 0) ||
      (query.freeOnly && o.priceMax !== 0) ||
      (query.maxBudget !== undefined &&
        (o.currency !== "VND" || o.priceMax > query.maxBudget))
    )
      return false;
    return !!priceEvidence(o);
  });
  const offer = eligible[0];
  if (!offer && (tier || p.admission !== "any" || query.maxBudget !== undefined))
    return;
  const priceSource = offer && priceEvidence(offer);
  return {
    ...candidate,
    event: tier ? { ...event, offers: eligible } : event,
    source,
    offer,
    priceSource,
    accessSource:
      p.access === "any" && !compare
        ? undefined
        : access.status === "verified"
          ? accessSource
          : undefined,
  };
}

export function selectPicks(
  items: Candidate[],
  p: Preferences,
  query: SearchEventsRequest,
  now: number,
  compare = false,
  tier?: (offer: TicketOffer) => boolean,
) {
  const seen = new Set<string>();
  const persisted = new Set(
    items.filter((i) => i.persisted).map((i) => i.event.id),
  );
  const picks = [];
  for (const item of items) {
    const pick = match(item, p, query, now, compare, tier);
    if (!pick || seen.has(item.event.id)) continue;
    seen.add(item.event.id);
    picks.push({ ...pick, persisted: persisted.has(pick.event.id) });
    if (picks.length === 5) break;
  }
  return picks;
}
export type PickResult = ReturnType<typeof selectPicks>[number];

function catalogPage(data: unknown): data is CatalogSearchResponse {
  return (
    isSearch(data) &&
    data.events.length <= 20 &&
    "nextCursor" in data &&
    (data.nextCursor === null ||
      (typeof data.nextCursor === "string" &&
        /^[\w-]{1,400}$/.test(data.nextCursor)))
  );
}

export async function recommend(
  p: Preferences,
  locale: Locale,
  signal: AbortSignal,
  catalogOnly = false,
  customQuery?: SearchEventsRequest,
  enough?: (items: Candidate[]) => boolean,
) {
  const query = customQuery ?? constraints(p, locale, Date.now());
  const items: Candidate[] = [];
  const append = (
    origin: Candidate["origin"],
    response: { events: Event[]; persistedEventIds?: string[] },
  ) => {
    for (const event of response.events) {
      items.push({
        origin,
        event,
        persisted: response.persistedEventIds?.includes(event.id) === true,
      });
    }
  };
  let issue: ReturnType<typeof searchIssue>;
  let aiFailed = false;
  let incomplete = false;
  let catalogError: unknown;
  // GET only, no second AI attempt. Sparse pages can have a continuation.
  const params = new URLSearchParams({ limit: "20" });
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) params.set(key, String(value));
  const cursors = new Set<string>();
  const stopAt = performance.now() + ASSISTANT_CATALOG_MS;
  while (selectPicks(items, p, query, Date.now()).length < 5) {
    signal.throwIfAborted();
    try {
      const remaining = catalogOnly ? Math.ceil(stopAt - performance.now()) : 5000;
      if (remaining <= 0) { incomplete = true; break; }
      const page = await apiRequest(
        "/api/catalog/events?" + params,
        catalogPage,
        { signal },
        remaining,
      );
      append("catalog", page);
      issue ??= searchIssue(page.warnings);
      if (issue) incomplete = true;
      if (!page.nextCursor || enough?.(items)) break;
      if (cursors.size === 3 || cursors.has(page.nextCursor)) {
        incomplete = true;
        break;
      }
      cursors.add(page.nextCursor);
      params.set("cursor", page.nextCursor);
    } catch (error) {
      if (signal.aborted || (catalogOnly && !items.length)) throw error;
      catalogError = error;
      incomplete = true;
      break;
    }
  }
  signal.throwIfAborted();
  if (!catalogOnly && selectPicks(items, p, query, Date.now()).length < 5) {
    const message =
      locale === "vi"
        ? "Tìm tối đa 5 sự kiện sắp tới theo các điều kiện đã chọn. Ưu tiên danh mục sự kiện."
        : "Find up to 5 upcoming events with the selected filters. Prefer the event catalog.";
    try {
      const response = await apiRequest(
          API_PATHS.assistant,
          isAssistant,
          {
            ...jsonBody({ message, locale, constraints: query, history: [] }),
            signal,
          },
          ASSISTANT_CLIENT_MS,
        );
      append("assistant", response);
      issue = searchIssue(response.warnings) ?? issue;
      if (issue) incomplete = true;
    } catch {
      signal.throwIfAborted();
      if (catalogError && !items.length) throw catalogError;
      aiFailed = true;
    }
  }

  signal.throwIfAborted();
  return { items, query, aiFailed, incomplete, issue, receivedAt: Date.now() } as const;
}
