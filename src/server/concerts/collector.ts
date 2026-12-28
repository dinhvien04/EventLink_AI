import type { Event, Evidence, TicketOffer } from "../../contracts/eventlink.ts";
import {
  concertListingLinks,
  concertArtistIdentity,
  parseConcertInstant,
  configuredTrust,
  extractEvents,
  normalizeIdentity,
  trusted,
  visibleText,
  type ExtractedEvent,
  type TrustPolicy,
} from "../events/extraction.ts";
import { InputError } from "../events/validation.ts";
import { configuredLimits, LimitGate, RequestBudget } from "../search/limits.ts";
import { checkedUrl, createPageReader, readTicketmasterDiscovery, TICKETMASTER_LISTING_URL, type Page, type PageReader } from "../search/reader.ts";
import { RetrievalError, suspiciousText } from "../search/types.ts";
import { canonicalUrl } from "../search/url.ts";
import { ticketmasterObservations } from "./ticketmaster.ts";

export interface ConcertSource {
  id: string;
  url: string;
  kind: "listing" | "event";
}
export interface ConcertCollectionOptions {
  /** Scheduler clock at batch start (ISO timestamp with explicit timezone). */
  now: string;
  maxPages: number;
  deadlineMs: number;
  /** Trusted server-side dependencies only; never accept via request/model JSON. */
  reader?: PageReader;
  trust?: TrustPolicy;
  /** Exact root/detail URLs separately approved for recurring collection. */
  allowedUrls?: readonly string[];
}
export interface ConcertObservation {
  event: Event;
  artistNames: string[];
  onSaleAt: string | null;
  observedAt: string;
  /** Server-derived exact observation scope; absent means notification-ineligible. */
  provenance?: { sourceUrl: string; direct: boolean };
}
export interface ConcertBatchResult {
  sourceId: string;
  items: ConcertObservation[];
  warnings: string[];
  /** Traversal was bounded and successful; never a deletion signal. */
  complete: boolean;
  cost: {
    pagesAttempted: number;
    httpReads: number;
    maxHttpReads: number;
    providerCalls: 0;
  };
}
const MAX_PAGES = 8;
const MAX_DEADLINE_MS = 25_000;
const MAX_HTTP_READS = 12;
const MAX_CONCURRENT_BATCHES = 2;
const MAX_EVIDENCE = 40; // Existing durable catalog contract.
const MAX_PAGE_BYTES = 512_000;

/** Upper bound for durable quota reservation BEFORE any page reads. */
export function concertBatchBudget(options: Pick<ConcertCollectionOptions, "maxPages" | "deadlineMs">) {
  const { maxPages, deadlineMs } = options;
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > MAX_PAGES ||
      !Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > MAX_DEADLINE_MS)
    throw new InputError("Invalid concert batch page/deadline limit.");
  // Same-canonical redirects: at most one robots + three page requests per attempt.
  return {
    maxPages,
    maxHttpReads: Math.min(MAX_HTTP_READS, maxPages * 4),
    maxItems: maxPages * 12,
    deadlineMs,
    providerCalls: 0 as const,
  };
}

const localGate = new LimitGate(configuredLimits());
const defaultReader = createPageReader();
let activeBatches = 0;
class CountingBudget extends RequestBudget {
  httpReads = 0;
  override useRead() {
    super.useRead();
    this.httpReads++;
  }
}
function reviewedUrl(url: unknown, trust: TrustPolicy): url is string {
  if (typeof url !== "string" || !url.startsWith("https://") ||
      canonicalUrl(url) !== url || !trusted(trust.sourceType(url))) return false;
  try { checkedUrl(url); return true; } catch { return false; }
}
const fresh = (time: string, now: number) => {
  const instant = parseConcertInstant(time);
  const elapsed = instant === null ? NaN : now - Date.parse(instant);
  return Number.isFinite(elapsed) && elapsed >= -5000 && elapsed <= 120_000;
};
const warningCode = (err: unknown) =>
  err instanceof RetrievalError ? err.code : "UNAVAILABLE";

interface Candidate {
  data: ExtractedEvent;
  observedAt: string;
  listingOnly: boolean;
}
interface CollectedPage {
  page: Page;
  items: ExtractedEvent[];
  listingContainer: boolean;
}
type Adapter = (page: CollectedPage) => {
  items: ExtractedEvent[];
  detailUrls: string[];
  truncated: boolean;
  unsafe?: boolean;
  offPage?: boolean;
};

/** Only event pages (no recursive discovery) and one-hop listing/feed pages. */
const adapters: Record<ConcertSource["kind"], Adapter> = {
  event: p => ({
    items: p.items.filter(i => !i.concertDetails?.detailDeclared),
    detailUrls: [],
    truncated: p.items.length >= 12,
    offPage: p.items.some(i => i.concertDetails?.detailDeclared),
  }),
  listing: p => {
    const links = concertListingLinks(p.page);
    // An embedded event with a declared detail URL must be checked at the
    // detail page. Don't assign the listing URL as its authoritative detail.
    const items = p.items.filter(item =>
      !item.concertDetails?.detailDeclared
    );
    return { items, detailUrls: links.urls, truncated: links.truncated, unsafe: links.unsafe };
  },
};

function mergeObservations(candidates: Candidate[], markIncomplete: (warning: string) => void): ConcertObservation {
  // Canonical ID equality only. Never merge different sessions or venues by title.
  const sorted = [...candidates].sort((a, b) =>
    Number(a.listingOnly) - Number(b.listingOnly) ||
    a.data.sourceUrl.localeCompare(b.data.sourceUrl)
  );
  const primary = sorted[0], base = primary.data.event;
  const others = sorted.slice(1);
  const direct = !primary.listingOnly && candidates.length === 1;
  const saleWindowAmbiguous = sorted.some(c => c.data.concertDetails?.saleWindowAmbiguous);
  const evidence = new Map<string, Evidence>();
  // An explicit invalid/conflicting window is not a mere absence of metadata.
  // Do not resurrect a common release claim from a different duplicate page.
  const retain = (e: Evidence) => {
    if (!direct && ["concert_occurrence_identifier", "event_lifecycle"].includes(e.claim)) return;
    if (!(saleWindowAmbiguous && e.claim === "ticket_sale_start")) evidence.set(e.id, e);
  };
  for (const e of base.evidence) retain(e);
  // Retain each known corroborating URL before adding its other claims.
  for (const item of others)
    for (const e of item.data.event.evidence.filter(e => e.claim === "official_source"))
      retain(e);
  for (const item of others)
    for (const e of item.data.event.evidence) retain(e);
  const evidenceOverflow = evidence.size > MAX_EVIDENCE;
  if (evidenceOverflow) markIncomplete("DUPLICATE_EVIDENCE_LIMIT");
  const retained = [...evidence.values()].slice(0, MAX_EVIDENCE);
  const retainedIds = new Set(retained.map(e => e.id));
  const offers = base.offers.map((offer): TicketOffer => {
    const category = normalizeIdentity(offer.category);
    const ambiguous = base.offers.filter(o => normalizeIdentity(o.category) === category).length !== 1;
    const disagreement = others.some(({ data }) => {
      const matches = data.event.offers.filter(o => normalizeIdentity(o.category) === category);
      return matches.length !== 1 || matches[0].id !== offer.id || matches[0].status !== offer.status ||
        matches[0].priceMin !== offer.priceMin || matches[0].priceMax !== offer.priceMax ||
        matches[0].currency !== offer.currency;
    });
    if (ambiguous || disagreement || evidenceOverflow) {
      markIncomplete("DUPLICATE_OFFER_CONFLICT");
      return {
        ...offer, status: "UNKNOWN", priceMin: null, priceMax: null, currency: null,
        bookingUrl: null, checkedAt: null,
        evidenceIds: offer.evidenceIds.filter(id => retainedIds.has(id)),
        explanation: "Duplicate source observations disagree or do not identify the same category.",
      };
    }
    // Listing/feed inventory may be stale or incomplete even if explicitly marked.
    // Neither positive nor negative category stock is a direct observation.
    if (primary.listingOnly && (offer.status === "AVAILABLE_VERIFIED" || offer.status === "SOLD_OUT"))
      return {
        ...offer, status: "UNKNOWN",
        explanation: "Listing inventory signal is not a direct ticket availability check.",
      };
    return offer;
  });
  if (others.some(({ data }) => data.event.offers.some(o =>
    !base.offers.some(b => normalizeIdentity(b.category) === normalizeIdentity(o.category)))))
    markIncomplete("DUPLICATE_OFFER_SCOPE_MISMATCH");

  // Never silently choose between incompatible explicit metadata. Require
  // retained provenance for every emitted claim.
  const lineups = sorted.map(c => c.data.concertDetails?.artistNames ?? []).filter(a => a.length);
  const lineupKeys = new Set(lineups.map(a => [...new Set(a.map(concertArtistIdentity))].sort().join("|")));
  const saleTimes = new Set(sorted.map(c => c.data.concertDetails?.onSaleAt ?? null).filter((v): v is string => v !== null));
  if (lineupKeys.size > 1) markIncomplete("CONFLICTING_ARTIST_NAMES");
  if (saleTimes.size > 1) markIncomplete("CONFLICTING_ON_SALE_AT");
  const artistNames = lineupKeys.size === 1 && retained.some(e => e.claim === "artist_names")
    ? lineups[0] : [];
  const onSaleAt = !saleWindowAmbiguous && saleTimes.size === 1 && retained.some(e => e.claim === "ticket_sale_start")
    ? [...saleTimes][0] : null;

  const accessibilityConflict = others.some(({ data }) =>
    base.accessibility.status === "verified" && data.event.accessibility.status === "verified" &&
    base.accessibility.details !== data.event.accessibility.details);
  if (accessibilityConflict) markIncomplete("CONFLICTING_ACCESSIBILITY");
  return {
    event: {
      ...base, evidence: retained, offers,
      ...(accessibilityConflict ? { accessibility: { status: "unknown" as const, details: null, evidenceIds: [] } } : {}),
    },
    artistNames,
    onSaleAt,
    observedAt: primary.observedAt,
    provenance: {
      sourceUrl: primary.data.sourceUrl,
      // A merged or inline observation is not an exact single direct snapshot.
      direct,
    },
  };
}

/**
 * Server-only entrypoint for scheduler-owned, reviewed registry entries.
 * No public/model input, search providers, persistence, scheduling or notifications.
 * Lead must reserve shared durable quotas and review exact source ownership.
 */
export async function collectConcertBatch(
  source: ConcertSource,
  options: ConcertCollectionOptions,
): Promise<ConcertBatchResult> {
  const caps = concertBatchBudget(options);
  const instant = parseConcertInstant(options.now);
  if (instant === null)
    throw new InputError("Invalid concert scheduler timestamp.");
  const startedAt = Date.parse(instant);
  if (!source || typeof source.id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(source.id))
    throw new InputError("Invalid concert source identifier.");
  const trust = options.trust ?? configuredTrust();
  let reader = options.reader ?? defaultReader;
  let ticketmasterKey: string | undefined;
  const result: ConcertBatchResult = {
    sourceId: source.id, items: [], warnings: [], complete: true,
    cost: { pagesAttempted: 0, httpReads: 0, maxHttpReads: caps.maxHttpReads, providerCalls: 0 },
  };
  function markIncomplete(warning: string) {
    result.complete = false;
    if (!result.warnings.includes(warning)) result.warnings.push(warning);
  }
  if ((source.kind !== "event" && source.kind !== "listing") || !reviewedUrl(source.url, trust)) {
    markIncomplete("SOURCE_CONFIG_UNREVIEWED");
    return result;
  }
  if (options.allowedUrls && !options.allowedUrls.includes(source.url)) {
    markIncomplete("SOURCE_COLLECTION_PERMISSION_MISSING");
    return result;
  }
  // A reviewed registry entry alone cannot authorize the opt-in API. No
  // generic reader fallback for alternate paths/queries on the API host.
  const isTicketmaster = new URL(source.url).hostname === "app.ticketmaster.com";
  if (isTicketmaster) {
    if (source.kind !== "listing" || source.url !== TICKETMASTER_LISTING_URL ||
        trust.sourceType(source.url) !== "authorized_seller") {
      markIncomplete("TICKETMASTER_SOURCE_UNREVIEWED");
      return result;
    }
    if (process.env.EVENTLINK_TICKETMASTER_CONCERTS_ENABLED !== "1") {
      markIncomplete("TICKETMASTER_DISABLED");
      return result;
    }
    const key = process.env.TICKETMASTER_API_KEY;
    if (!key || !/^[A-Za-z0-9_-]{10,128}$/.test(key)) {
      markIncomplete("TICKETMASTER_KEY_MISSING");
      return result;
    }
    ticketmasterKey = key;
    reader = options.reader ?? ((url, budget) => readTicketmasterDiscovery(url, key, budget));
  }
  if (activeBatches >= MAX_CONCURRENT_BATCHES) {
    markIncomplete("SOURCE_BATCH_BUSY");
    return result;
  }
  try { localGate.start(); }
  catch (err) { markIncomplete("SOURCE_" + warningCode(err)); return result; }
  activeBatches++;
  const budget = new CountingBudget(new LimitGate({
    ...configuredLimits({}), perRequestReads: caps.maxHttpReads,
    perRequestSearchCalls: 0, requestTimeoutMs: caps.deadlineMs,
  }));
  const started = performance.now();
  const now = () => startedAt + (performance.now() - started);
  const expired = () => budget.signal.aborted || performance.now() - started >= caps.deadlineMs;
  const candidates = new Map<string, Candidate[]>();
  const origin = new URL(source.url).origin;

  async function read(url: string, phase: "SOURCE" | "DETAIL"): Promise<CollectedPage | null> {
    if (expired()) { markIncomplete("BATCH_DEADLINE"); return null; }
    if (result.cost.pagesAttempted >= caps.maxPages || budget.httpReads >= caps.maxHttpReads) {
      markIncomplete("BATCH_PAGE_OR_READ_LIMIT");
      return null;
    }
    if (!reviewedUrl(url, trust) || new URL(url).origin !== origin) {
      markIncomplete(phase + "_UNREVIEWED_URL");
      return null;
    }
    if (options.allowedUrls && !options.allowedUrls.includes(url)) {
      markIncomplete(phase + "_COLLECTION_PERMISSION_MISSING");
      return null;
    }
    result.cost.pagesAttempted++;
    let onAbort: (() => void) | undefined;
    try {
      // Real reader honors abort at every DNS/socket read. Race also prevents
      // a late server-injected reader response from becoming an observation.
      const timeout = new Promise<never>((_, reject) => {
        onAbort = () => reject(new RetrievalError("TIMEOUT"));
        budget.signal.addEventListener("abort", onAbort, { once: true });
        if (budget.signal.aborted) onAbort();
      });
      const page = await Promise.race([reader(url, budget, url), timeout]);
      if (expired()) throw new RetrievalError("TIMEOUT");
      if (canonicalUrl(page.url) !== url || !reviewedUrl(url, trust))
        throw new RetrievalError("BLOCKED_SOURCE");
      if (typeof page.content !== "string" || Buffer.byteLength(page.content) > MAX_PAGE_BYTES ||
          !["text/html", "application/xhtml+xml", "application/json", "application/ld+json", "text/plain"].includes(page.contentType))
        throw new RetrievalError("INVALID_RESPONSE");
      if (!fresh(page.retrievedAt, now())) { markIncomplete(phase + "_STALE_SOURCE"); return null; }
      const visible = visibleText(page);
      if (suspiciousText(visible) || /\b(?:verify you are human|captcha challenge|access denied|sign in to continue)\b/i.test(visible))
        throw new RetrievalError("BLOCKED_SOURCE");
      if (isTicketmaster) {
        // Source-specific JSON envelope; do not pass API responses through
        // the ordinary HTML/JSON-LD extractor or follow links in the payload.
        const approved = new Set((process.env.EVENTLINK_TICKETMASTER_APPROVED_IMAGE_URLS ?? "")
          .split(",").map(url => url.trim()).filter(Boolean));
        const items = ticketmasterObservations({ ...page, url, retrievedAt: new Date(Date.parse(page.retrievedAt)).toISOString() }, trust, approved, markIncomplete);
        if (ticketmasterKey && (page.content.includes(ticketmasterKey) || JSON.stringify(items).includes(ticketmasterKey)))
          throw new RetrievalError("INVALID_RESPONSE");
        if (expired()) throw new RetrievalError("TIMEOUT");
        result.items = items;
        return { page, items: [], listingContainer: true };
      }
      const diagnostics = new Set<string>();
      const extracted = extractEvents(page, trust, now(), true, diagnostics);
      const listingContainer = diagnostics.delete("STRUCTURED_LIST_CONTAINER");
      if (listingContainer && (phase === "DETAIL" || source.kind === "event"))
        markIncomplete(phase + "_LIST_CONTAINER_NOT_DIRECT");
      for (const warning of diagnostics) markIncomplete(warning);
      if (extracted.length >= 12) markIncomplete(phase + "_EXTRACTION_LIMIT");
      const items = extracted.filter(i => i.event.category === "concert");
      for (const item of items) {
        // Public booking links are still untrusted source data. Apply the
        // same restricted path/query and exact reviewed-host policy before
        // returning them; never read them as part of collection.
        for (const offer of item.event.offers) {
          if (offer.bookingUrl && !reviewedUrl(offer.bookingUrl, trust)) {
            offer.bookingUrl = null;
            markIncomplete("UNREVIEWED_BOOKING_URL");
          }
        }
      }
      if (expired()) throw new RetrievalError("TIMEOUT");
      return { page, items, listingContainer };
    } catch (err) {
      markIncomplete(phase + "_" + warningCode(err));
      return null;
    } finally {
      if (onAbort) budget.signal.removeEventListener("abort", onAbort);
    }
  }
  function addItems(page: CollectedPage, items: ExtractedEvent[], listingOnly: boolean) {
    for (const data of items) {
      if (!data.event.officialUrl || data.warnings.includes("STALE_SOURCE")) {
        markIncomplete("SOURCE_STALE_OR_UNREVIEWED");
        continue;
      }
      for (const warning of data.warnings) {
        if (warning === "CONFLICTING_PRICE" || warning === "CONFLICTING_OFFER") markIncomplete(warning);
        else if (!result.warnings.includes(warning)) result.warnings.push(warning);
      }
      const list = candidates.get(data.event.id) ?? [];
      list.push({ data, observedAt: new Date(Date.parse(page.page.retrievedAt)).toISOString(), listingOnly });
      candidates.set(data.event.id, list);
    }
  }

  try {
    const initial = await read(source.url, "SOURCE");
    if (isTicketmaster) {
      if (!result.items.length) markIncomplete("NO_CONCERT_DATA");
      if (expired()) { result.items = []; markIncomplete("BATCH_DEADLINE"); }
      return result;
    }
    if (initial) {
      const plan = adapters[source.kind](initial);
      if (plan.truncated) markIncomplete("SOURCE_EXTRACTION_LIMIT");
      if (plan.unsafe) markIncomplete("DETAIL_UNSAFE_URL");
      if (plan.offPage) markIncomplete("DETAIL_DECLARED_OTHER_URL");
      addItems(initial, plan.items, source.kind === "listing" || initial.listingContainer);
      // No recursion, pagination, external-host traversal or provider search.
      const visited = new Set([source.url]);
      for (const url of plan.detailUrls) {
        if (visited.has(url)) continue;
        visited.add(url);
        if (!reviewedUrl(url, trust) || new URL(url).origin !== origin) {
          markIncomplete("DETAIL_UNREVIEWED_URL");
          continue;
        }
        if (expired() || result.cost.pagesAttempted >= caps.maxPages || budget.httpReads >= caps.maxHttpReads) {
          markIncomplete(expired() ? "BATCH_DEADLINE" : "BATCH_PAGE_OR_READ_LIMIT");
          break;
        }
        const detail = await read(url, "DETAIL");
        if (!detail) continue;
        const detailPlan = adapters.event(detail);
        if (detailPlan.offPage) markIncomplete("DETAIL_DECLARED_OTHER_URL");
        if (!detailPlan.items.length) markIncomplete("DETAIL_NO_CONCERT");
        if (detailPlan.truncated) markIncomplete("DETAIL_EXTRACTION_LIMIT");
        addItems(detail, detailPlan.items, detail.listingContainer);
      }
    }
    // Earlier observations may expire while a later detail is being read.
    result.items = [];
    for (const group of candidates.values()) {
      const current = group.filter(c => fresh(c.observedAt, now()));
      if (current.length !== group.length) markIncomplete("BATCH_STALE_OBSERVATION");
      // Legacy catalog IDs intentionally stay unchanged. If a publisher
      // explicitly distinguishes showings that collide on that ID, quarantine
      // the group instead of overwriting/combining unrelated ticket history.
      const identities = new Set(current.map(c => c.data.concertDetails?.occurrenceCandidate).filter(Boolean));
      if (identities.size > 1) { markIncomplete("CONFLICTING_CONCERT_OCCURRENCE_ID"); continue; }
      if (current.length) result.items.push(mergeObservations(current, markIncomplete));
    }
    if (!result.items.length) markIncomplete("NO_CONCERT_DATA");
    if (expired()) markIncomplete("BATCH_DEADLINE");
    return result;
  } finally {
    result.cost.httpReads = budget.httpReads;
    activeBatches--;
  }
}
