import type {
  Event,
  Evidence,
  TicketStatus,
} from "../../contracts/eventlink.ts";
import {
  concertArtistIdentity,
  parseConcertInstant,
  stableId,
  type TrustPolicy,
} from "../events/extraction.ts";
import { checkedUrl, type Page } from "../search/reader.ts";
import { isRecord, safeText, suspiciousText } from "../search/types.ts";
import { canonicalUrl } from "../search/url.ts";
import type { ConcertObservation } from "./collector.ts";

const MAX_EVENTS = 12;
const obj = (value: unknown) => (isRecord(value) ? value : {});
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max
    ? safeText(value, max) || null
    : null;
const music = (value: unknown) =>
  Array.isArray(value) &&
  value.length <= 12 &&
  value.some((c) => obj(obj(c).segment).name === "Music");
const providerId = (v: unknown) =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(v) ? v : null;

function safeHttps(value: unknown): string | null {
  const url = canonicalUrl(value);
  if (!url?.startsWith("https://") || url.length > 1400) return null;
  try {
    checkedUrl(url);
    return url;
  } catch {
    return null;
  }
}
function publishedPrice(
  value: unknown,
): { min: number; max: number; currency: string } | null {
  if (!Array.isArray(value) || !value.length || value.length > 12) return null;
  const ranges = value.map(obj);
  // This pilot only accepts a coherent published SGD aggregate, not SKU-level prices.
  const validAmount = (n: unknown): n is number =>
    typeof n === "number" &&
    Number.isFinite(n) &&
    n >= 0 &&
    n <= 1e10 &&
    Math.abs(n * 100 - Math.round(n * 100)) < 0.0001;
  const first = ranges[0];
  if (
    first.type !== "standard" ||
    first.currency !== "SGD" ||
    !validAmount(first.min) ||
    !validAmount(first.max) ||
    first.min > first.max ||
    !ranges.every(
      (r) =>
        r.type === first.type &&
        r.currency === first.currency &&
        r.min === first.min &&
        r.max === first.max,
    )
  )
    return null;
  return { min: first.min, max: first.max, currency: first.currency };
}
function dateOnly(value: unknown): boolean {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    parseConcertInstant(value + "T00:00:00Z") !== null
  );
}

function normalize(
  raw: Record<string, unknown>,
  page: Page,
  trust: TrustPolicy,
  approvedImageUrls: ReadonlySet<string>,
  warn: (code: string) => void,
): ConcertObservation | null {
  if (
    raw.type !== "event" ||
    raw.test === true ||
    !music(raw.classifications)
  ) {
    warn("TICKETMASTER_NON_MUSIC_OR_TEST");
    return null;
  }
  const id = providerId(raw.id),
    title = text(raw.name, 220);
  const officialUrl = safeHttps(raw.url);
  if (
    !id ||
    !title ||
    !officialUrl ||
    trust.sourceType(officialUrl) !== "authorized_seller" ||
    new URL(officialUrl).hostname === "app.ticketmaster.com" ||
    new URL(officialUrl).pathname === "/"
  ) {
    warn("TICKETMASTER_IDENTITY_OR_LINK_UNREVIEWED");
    return null;
  }
  const embedded = obj(raw._embedded);
  // Don't collapse multi-venue listings into a single assumed venue.
  const venues = embedded.venues;
  if (!Array.isArray(venues) || venues.length !== 1) {
    warn("TICKETMASTER_VENUE_AMBIGUOUS");
    return null;
  }
  const location = obj(venues[0]),
    country = obj(location.country);
  const venue = text(location.name, 180),
    city = text(obj(location.city).name, 100);
  if (country.countryCode !== "SG" || !venue || !city) {
    warn("TICKETMASTER_LOCATION_UNVERIFIED");
    return null;
  }
  const dates = obj(raw.dates),
    start = obj(dates.start);
  const startsAt = parseConcertInstant(start.dateTime);
  if (
    start.dateTBD === true ||
    start.dateTBA === true ||
    (start.dateTime !== undefined && !startsAt) ||
    (!startsAt && !dateOnly(start.localDate))
  ) {
    warn("TICKETMASTER_EVENT_DATE_INVALID");
    return null;
  }
  // Never convert local date/time into an inferred UTC instant.
  if (startsAt && (start.timeTBA === true || start.noSpecificTime === true)) {
    warn("TICKETMASTER_EVENT_TIME_AMBIGUOUS");
    return null;
  }
  const end = obj(dates.end);
  let endsAt = parseConcertInstant(end.dateTime);
  if (
    (end.dateTime !== undefined && !endsAt) ||
    (endsAt && startsAt && Date.parse(endsAt) < Date.parse(startsAt))
  ) {
    warn("TICKETMASTER_EVENT_END_INVALID");
    endsAt = null;
  }
  let timezone = text(dates.timezone, 80);
  if (timezone)
    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone });
    } catch {
      warn("TICKETMASTER_TIMEZONE_INVALID");
      timezone = null;
    }
  // Durable provider identity survives price, link and schedule changes.
  // Never fuzzy-merge distinct Ticketmaster sessions by name.
  const eventId = stableId("event", "ticketmaster-discovery", id);
  const evidence: Evidence[] = [];
  const add = (
    claim: string,
    excerpt: string,
    limitations: string,
    url = page.url,
  ) => {
    const e: Evidence = {
      id: stableId("ev", eventId, url, page.retrievedAt, claim, excerpt),
      url,
      title: "Ticketmaster Discovery API — " + title,
      sourceType: "authorized_seller",
      retrievedAt: page.retrievedAt,
      claim,
      excerpt,
      limitations,
    };
    evidence.push(e);
    return e.id;
  };
  const apiLimit =
    "Published authenticated Discovery listing observation; not a direct inventory check. Use the public seller link to recheck.";
  add(
    "event_identity",
    "id=" +
      id +
      "; name=" +
      title +
      "; start=" +
      (startsAt ?? start.localDate) +
      (endsAt ? "; end=" + endsAt : ""),
    apiLimit,
  );
  add("location", [venue, city, "SG"].join("; "), apiLimit);
  const linkId = add(
    "official_source",
    officialUrl,
    "Official seller link returned by Discovery API; target page was not independently fetched.",
    officialUrl,
  );
  add("published_event_link", officialUrl, apiLimit);
  const organizer = text(obj(raw.promoter).name, 180);
  if (organizer) add("organizer", organizer, apiLimit);

  const names = new Map<string, string>();
  const attractions = embedded.attractions;
  if (Array.isArray(attractions)) {
    if (attractions.length > 12) warn("TICKETMASTER_ATTRACTION_LIMIT");
    for (const attraction of attractions.slice(0, 12).map(obj)) {
      const name = text(attraction.name, 120);
      if (
        name &&
        music(attraction.classifications) &&
        !/^(?:tba|tbd|unknown|https?:)/i.test(name)
      )
        names.set(concertArtistIdentity(name), name);
    }
  }
  const artistNames = [...names.values()].sort();
  if (artistNames.length)
    add(
      "artist_names",
      "_embedded.attractions.name=" + artistNames.join("; "),
      "Explicit music attractions listed by the provider; lineup may be incomplete.",
    );

  const rawPublicSale = obj(raw.sales).public;
  const publicSale = obj(rawPublicSale);
  const startSale = parseConcertInstant(publicSale.startDateTime);
  const endSale = parseConcertInstant(publicSale.endDateTime);
  const code = obj(dates.status).code;
  const knownStatus =
    code === "onsale" ||
    code === "offsale" ||
    code === "canceled" ||
    code === "postponed" ||
    code === "rescheduled";
  const observed = Date.parse(page.retrievedAt);
  const invalidWindow =
    (raw.sales !== undefined && !isRecord(raw.sales)) ||
    (rawPublicSale !== undefined && !isRecord(rawPublicSale)) ||
    (publicSale.startTBD !== undefined &&
      typeof publicSale.startTBD !== "boolean") ||
    (publicSale.startTBA !== undefined &&
      typeof publicSale.startTBA !== "boolean") ||
    (publicSale.startDateTime !== undefined && !startSale) ||
    (publicSale.endDateTime !== undefined && !endSale) ||
    (publicSale.startTBD === true && startSale !== null) ||
    (publicSale.startTBA === true && startSale !== null) ||
    (startSale !== null && endSale !== null && startSale >= endSale);
  const suspended =
    code === "canceled" || code === "postponed" || code === "rescheduled";
  const saleConflict =
    code === "onsale" &&
    ((startSale !== null && Date.parse(startSale) > observed) ||
      (endSale !== null && Date.parse(endSale) <= observed));
  if (invalidWindow || saleConflict) warn("TICKETMASTER_SALE_WINDOW_CONFLICT");
  if (code !== undefined && !knownStatus) warn("TICKETMASTER_STATUS_UNKNOWN");
  const onSaleAt =
    invalidWindow ||
    saleConflict ||
    suspended ||
    (code !== undefined && !knownStatus) ||
    publicSale.startTBD === true ||
    publicSale.startTBA === true
      ? null
      : startSale;
  const offerEvidence = [linkId];
  if (onSaleAt)
    offerEvidence.push(
      add(
        "ticket_sale_start",
        "Offer.availabilityStarts=" + onSaleAt,
        "Normalized from sales.public.startDateTime (public sale, not presale); announced schedule only.",
      ),
    );
  let status: TicketStatus = "UNKNOWN";
  if (code === "canceled") status = "CLOSED_OR_ENDED";
  else if (!invalidWindow && !saleConflict && !suspended) {
    if (onSaleAt && Date.parse(onSaleAt) > observed && code !== "onsale")
      status = "UPCOMING_RELEASE";
    else if (code === "onsale") status = "ON_SALE_UNVERIFIED";
    else if (code === "offsale" && endSale && Date.parse(endSale) <= observed)
      status = "CLOSED_OR_ENDED";
  }
  if (status !== "UNKNOWN")
    offerEvidence.push(
      add(
        "ticket_status",
        "dates.status.code=" +
          (typeof code === "string" ? code : "unknown") +
          (onSaleAt ? "; sales.public.startDateTime=" + onSaleAt : "") +
          (endSale ? "; sales.public.endDateTime=" + endSale : ""),
        apiLimit,
      ),
    );
  const range = publishedPrice(raw.priceRanges);
  if (raw.priceRanges !== undefined && !range)
    warn("TICKETMASTER_PRICE_RANGE_AMBIGUOUS");
  if (range)
    offerEvidence.push(
      add(
        "ticket_offer",
        "priceRanges.standard=" +
          range.min +
          "–" +
          range.max +
          " " +
          range.currency,
        "Event-wide published range, not a ticket category, fee-inclusive quote or stock signal.",
      ),
    );
  // Explicit per-image rights review is mandatory. No default licensing assumption,
  // downloads, CDN requests or schema additions. Evidence exposes only an approved reference.
  if (Array.isArray(raw.images)) {
    const image = raw.images
      .slice(0, 12)
      .map(obj)
      .find((i) => {
        const url = safeHttps(i.url);
        return (
          i.fallback === false && url !== null && approvedImageUrls.has(url)
        );
      });
    const url = image && safeHttps(image.url);
    if (url)
      add(
        "event_image",
        "images.url=" + url,
        "Exact image reference allowed by operator-documented rights review; no image file downloaded.",
      );
  }
  const event: Event = {
    id: eventId,
    title,
    category: "concert",
    organizer,
    startsAt,
    endsAt,
    timezone,
    venue,
    city,
    country: "Singapore",
    officialUrl,
    accessibility: { status: "unknown", details: null, evidenceIds: [] },
    evidence,
    offers: [
      {
        id: stableId("offer", eventId, "ticketmaster-standard-range"),
        category: "Published ticket range",
        seatingType: "unknown",
        priceMin: range?.min ?? null,
        priceMax: range?.max ?? null,
        currency: range?.currency ?? null,
        status,
        bookingUrl: officialUrl,
        checkedAt: page.retrievedAt,
        evidenceIds: offerEvidence,
        explanation:
          "Discovery listing only; availability and final price must be checked with the seller.",
      },
    ],
  };
  return { event, artistNames, onSaleAt, observedAt: page.retrievedAt };
}

/** Parse only the documented Discovery envelope. No detail/pagination/booking calls. */
export function ticketmasterObservations(
  page: Page,
  trust: TrustPolicy,
  approvedImageUrls: ReadonlySet<string>,
  warn: (code: string) => void,
): ConcertObservation[] {
  if (page.contentType !== "application/json" || suspiciousText(page.content)) {
    warn("TICKETMASTER_INVALID_RESPONSE");
    return [];
  }
  let data: Record<string, unknown>;
  try {
    data = obj(JSON.parse(page.content));
  } catch {
    warn("TICKETMASTER_INVALID_RESPONSE");
    return [];
  }
  const pagination = obj(data.page);
  if (
    !Number.isSafeInteger(pagination.totalPages) ||
    Number(pagination.totalPages) < 0 ||
    pagination.number !== 0 ||
    !Number.isSafeInteger(pagination.totalElements) ||
    Number(pagination.totalElements) < 0
  ) {
    warn("TICKETMASTER_INVALID_RESPONSE");
    return [];
  }
  const records = obj(data._embedded).events;
  if (
    pagination.totalPages === 0 &&
    pagination.totalElements === 0 &&
    records === undefined
  )
    return [];
  if (
    !Array.isArray(records) ||
    Number(pagination.totalElements) < records.length ||
    (pagination.totalPages === 0 && records.length > 0)
  ) {
    warn("TICKETMASTER_INVALID_RESPONSE");
    return [];
  }
  if (
    records.length > MAX_EVENTS ||
    Number(pagination.totalPages) > 1 ||
    Number(pagination.totalElements) > records.length
  )
    warn("TICKETMASTER_PAGINATION_LIMIT");
  const groups = new Map<string, (ConcertObservation | null)[]>();
  for (const value of records.slice(0, MAX_EVENTS)) {
    const raw = obj(value),
      id = providerId(raw.id);
    if (!id) {
      warn("TICKETMASTER_IDENTITY_OR_LINK_UNREVIEWED");
      continue;
    }
    const item = normalize(raw, page, trust, approvedImageUrls, warn);
    groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  const items: ConcertObservation[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (
      !first ||
      !group.every((item) => JSON.stringify(item) === JSON.stringify(first))
    ) {
      if (group.length > 1) warn("TICKETMASTER_DUPLICATE_CONFLICT");
      continue;
    }
    items.push(first);
  }
  return items;
}
