import { createHash } from "node:crypto";
import type { Evidence, TicketOffer, TicketStatus } from "../../contracts/eventlink.ts";
import { artistKey, type SmartNotificationKind } from "../../contracts/notifications.ts";
import { configuredTrust, normalizeIdentity, parseConcertInstant, trusted } from "../events/extraction.ts";
import { canonicalUrl } from "../search/url.ts";
import { checkedUrl } from "../search/reader.ts";
import { isConcertLifecycle } from "../concerts/identity-primitives.ts";
import { verifiedSaleStart } from "../db/concerts/sale-evidence.ts";
import type { ConcertNoticeSnapshot, NoticeOfferHistory, NotificationCandidate, RecipientEligibility, SmartNotificationStore } from "./port.ts";

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const utc = (v: unknown): v is string => typeof v === "string" && parseConcertInstant(v) === v;
const safeKey = (v: string) => typeof v === "string" && /^[\w.:-]{1,160}$/.test(v);
const offerId = (v: string) => /^offer_[a-f0-9]{24}$/.test(v);
const eventId = (v: string) => /^event_[a-f0-9]{24}$/.test(v);
const within = (at: string, now: string, age: number) =>
  utc(at) && utc(now) && Date.parse(at) <= Date.parse(now) && Date.parse(now) - Date.parse(at) <= age;
function reviewed(url: string, type: Evidence["sourceType"]): boolean {
  if (!url.startsWith("https://") || canonicalUrl(url) !== url || !trusted(type) || configuredTrust().sourceType(url) !== type) return false;
  try { checkedUrl(url); return true; } catch { return false; }
}
function proof(e: Evidence, url: string, at: string) {
  return e.url === url && reviewed(url, e.sourceType) && within(e.retrievedAt, at, 2 * MINUTE);
}
function validSnapshot(s: ConcertNoticeSnapshot, now: string, current = true) {
  return s.direct === true && s.complete === true && safeKey(s.sourceId) && safeKey(s.occurrenceKey) &&
    utc(s.observedAt) && utc(s.firstSeenAt) && s.firstSeenAt <= s.observedAt && s.observedAt <= now &&
    (!current || within(s.observedAt, now, 2 * MINUTE)) &&
    eventId(s.event.id) && s.event.category === "concert" && s.event.officialUrl === s.sourceUrl &&
    !!s.event.title && s.event.title.length <= 220 && s.event.evidence.length <= 40 &&
    s.event.evidence.some(e => e.claim === "official_source" && proof(e, s.sourceUrl, s.observedAt));
}
const related = (s: ConcertNoticeSnapshot, o: TicketOffer) =>
  s.event.evidence.filter(e => o.evidenceIds.includes(e.id));
/** Bind event identity to a precise named start from extraction, not a title match. */
function identity(s: ConcertNoticeSnapshot): Evidence[] {
  const start = s.event.startsAt;
  if (!utc(start)) return [];
  const claims = s.event.evidence.filter(e => e.claim === "event_identity");
  const prefix = "name=" + s.event.title + "; startDate=";
  return claims.length && claims.every(e => {
    const raw = e.excerpt;
    if (!proof(e, s.sourceUrl, s.observedAt) || !raw?.startsWith(prefix)) return false;
    const [date, ...rest] = raw.slice(prefix.length).split("; ");
    return parseConcertInstant(date) === start && (rest.length === 0 || (rest.length === 1 && rest[0].startsWith("endDate=")));
  }) ? claims : [];
}
type Signal = { inventory: string | null; state: string | null; starts: string | null; ends: string | null; eventEnd: string | null };
function parseStatus(e: Evidence, category: string): Signal | null {
  const prefix = "category=" + category + "; ";
  const raw = e.excerpt;
  if (!category || /[;\n\r]/.test(category) || !raw?.startsWith(prefix) || raw.length >= 400) return null;
  const value: Signal = { inventory: null, state: null, starts: null, ends: null, eventEnd: null };
  const keys = { availability: "inventory", eventStatus: "state", availabilityStarts: "starts", availabilityEnds: "ends", endDate: "eventEnd" } as const;
  for (const segment of raw.slice(prefix.length).split("; ")) {
    const at = segment.indexOf("=");
    const key = segment.slice(0, at);
    if (!Object.hasOwn(keys, key)) return null;
    const field = keys[key as keyof typeof keys], rawValue = segment.slice(at + 1);
    if (value[field] !== null) return null;
    if (field === "starts" || field === "ends" || field === "eventEnd") {
      if (!utc(rawValue)) return null;
    } else if (!/^[A-Za-z]+$/.test(rawValue)) return null;
    value[field] = rawValue;
  }
  if (value.starts && value.ends && value.ends <= value.starts) return null;
  return value;
}
function inventoryProof(input: { status: TicketStatus; category: string; evidence: Evidence[]; at: string; url: string }) {
  const { status, category, evidence, at, url } = input;
  const claims = evidence.filter(e => e.claim === "ticket_status");
  if (!claims.length) return null;
  const signals: Signal[] = [];
  for (const claim of claims) {
    if (!proof(claim, url, at)) return null;
    const s = parseStatus(claim, category);
    if (!s || (s.state && s.state !== "EventScheduled" && s.state !== "EventRescheduled") ||
      (s.eventEnd && s.eventEnd <= at) || (s.ends && s.ends <= at)) return null;
    if (status === "AVAILABLE_VERIFIED" && (!["InStock", "LimitedAvailability"].includes(s.inventory ?? "") || (s.starts && s.starts > at))) return null;
    if (status === "SOLD_OUT" && (s.inventory !== "SoldOut" || (s.starts && s.starts > at))) return null;
    if (status === "UPCOMING_RELEASE" && (!s.starts || s.starts <= at || s.inventory !== null)) return null;
    signals.push(s);
  }
  if (!["AVAILABLE_VERIFIED", "SOLD_OUT", "UPCOMING_RELEASE"].includes(status)) return null;
  const signatures = new Set(signals.map(s => JSON.stringify(s)));
  return signatures.size === 1 ? { claims, starts: signals[0].starts } : null;
}
function priceProof(input: { category: string; priceMin: number | null; priceMax: number | null; currency: string | null; evidence: Evidence[]; at: string; url: string }) {
  const { category, priceMin, priceMax, currency, evidence, at, url } = input;
  if (!category || /[;\n\r]/.test(category) || priceMin === null || priceMax === null || !Number.isFinite(priceMin) || !Number.isFinite(priceMax) ||
      priceMin < 0 || priceMax < priceMin || priceMax > 1e12 || !currency || !/^[A-Z]{3}$/.test(currency)) return null;
  const expected = `category=${category}; priceMin=${priceMin} ${currency}; priceMax=${priceMax} ${currency}`;
  const claims = evidence.filter(e => e.claim === "ticket_offer");
  return claims.length && claims.every(e => proof(e, url, at) && e.excerpt === expected)
    ? { claims, priceMin, priceMax, currency, value: `${priceMin}–${priceMax} ${currency}` } : null;
}
/** Explicit event lifecycle state only, never infer cancel from ended or absence. */
function lifecycle(s: ConcertNoticeSnapshot) {
  const values = new Set<string>(), claims: Evidence[] = [];
  function ambiguous() { return { state: null, claims: [], ambiguous: true }; }
  for (const e of s.event.evidence) {
    if (!["event_closed", "ticket_status", "event_lifecycle"].includes(e.claim) || !e.excerpt?.includes("eventStatus=")) continue;
    if (!proof(e, s.sourceUrl, s.observedAt) || e.excerpt.length >= 400) return ambiguous();
    let state: string | null = null;
    if (e.claim === "ticket_status") {
      const offers = s.event.offers.filter(o => o.evidenceIds.includes(e.id));
      if (offers.length !== 1) return ambiguous();
      const signal = parseStatus(e, offers[0].category);
      if (!signal) return ambiguous();
      state = signal.state;
    } else if (e.claim === "event_lifecycle") {
      const match = /^eventStatus=(Event[A-Za-z]+)$/.exec(e.excerpt);
      if (!match || !isConcertLifecycle(match[1])) return ambiguous();
      state = match[1];
    } else {
      const match = /^eventStatus=(?:https?:\/\/schema\.org\/)?(Event[A-Za-z]+|unspecified); endDate=(unknown|[^;]+)$/.exec(e.excerpt);
      if (!match || (match[2] !== "unknown" && !utc(match[2]))) return ambiguous();
      if (match[1] !== "unspecified") state = match[1];
    }
    if (state) { values.add(state); claims.push(e); }
  }
  return values.size > 1 ? ambiguous() : { state: [...values][0] ?? null, claims, ambiguous: false };
}
const sameOccurrence = (a: ConcertNoticeSnapshot, b: ConcertNoticeSnapshot) =>
  a.sourceId === b.sourceId && a.sourceUrl === b.sourceUrl && a.occurrenceKey === b.occurrenceKey;

export interface DetectConcertNoticesInput {
  current: ConcertNoticeSnapshot;
  previous: ConcertNoticeSnapshot | null;
  /** Existing exact-source ticket history. No client data or source-less public history. */
  history: readonly NoticeOfferHistory[];
  now: string;
}
export function detectConcertNotices({ current: c, previous, history, now }: DetectConcertNoticesInput): NotificationCandidate[] {
  if (!utc(now) || !validSnapshot(c, now) || history.length > 240) return [];
  const identityNow = identity(c);
  if (!identityNow.length) return [];
  const old = previous && sameOccurrence(c, previous) && validSnapshot(previous, now, false) &&
    previous.observedAt < c.observedAt && previous.firstSeenAt === c.firstSeenAt && identity(previous).length ? previous : null;
  // A supplied but conflicting/invalid previous observation is not a new event.
  if (previous && !old) return [];
  const result: NotificationCandidate[] = [];
  function emit(kind: SmartNotificationKind, data: { offer?: string; artist?: string; oldValue?: string; value: string; proof: Evidence[]; discriminator: string[] }) {
    const key = createHash("sha256").update(JSON.stringify([kind, c.sourceId, c.occurrenceKey, data.offer ?? null, data.artist ? artistKey(data.artist) : null, ...data.discriminator])).digest("hex");
    const occurrenceProof = [c, ...(old ? [old] : [])].flatMap(s => s.event.evidence.filter(e => e.claim === "concert_occurrence_identifier" && proof(e,s.sourceUrl,s.observedAt)));
    const evidence = [...new Map([...identityNow, ...occurrenceProof, ...data.proof].map(e => [e.id, e])).values()];
    if (evidence.length > 40) return;
    result.push({ key, kind, eventId: c.event.id, previousEventId: old?.event.id ?? null, offerId: data.offer ?? null,
      artistName: data.artist ?? null, title: c.event.title, oldValue: data.oldValue ?? null, newValue: data.value, observedAt: c.observedAt, evidence });
  }
  const state = lifecycle(c), priorState = old ? lifecycle(old) : null;
  if (state.ambiguous || priorState?.ambiguous) return [];
  const stopped = state?.state === "EventCancelled" || state?.state === "EventPostponed";
  // New-in-catalog, not a claim about when the organizer published it.
  if (!previous && c.firstSeenAt === c.observedAt && !stopped && utc(c.event.startsAt) && c.event.startsAt > now &&
      c.artistNames.length > 0 && c.artistNames.length <= 12 && c.artistNames.every(n => artistKey(n))) {
    const claims = c.event.evidence.filter(e => e.claim === "artist_names");
    if (claims.length && claims.every(e => proof(e, c.sourceUrl, c.observedAt) && e.excerpt === "performer.name=" + c.artistNames.join("; "))) {
      const seen = new Set<string>();
      for (const name of c.artistNames) {
        const key = artistKey(name)!;
        if (seen.has(key)) continue; seen.add(key);
        emit("ARTIST_CONCERT_NEW", { artist: name, value: c.event.startsAt, proof: claims, discriminator: [c.firstSeenAt] });
      }
    }
  }
  if (old && state && state.state !== priorState?.state) {
    if (state.state === "EventCancelled" || state.state === "EventPostponed")
      emit(state.state === "EventCancelled" ? "CONCERT_CANCELLED" : "CONCERT_POSTPONED", {
        oldValue: priorState?.state ?? undefined, value: state.state, proof: [...identity(old), ...state.claims],
        discriminator: [old.observedAt, c.observedAt] });
  }
  if (old && !stopped && state?.state === "EventRescheduled" && utc(old.event.startsAt) && utc(c.event.startsAt) && old.event.startsAt !== c.event.startsAt)
    emit("CONCERT_RESCHEDULED", { oldValue: old.event.startsAt, value: c.event.startsAt, proof: [...identity(old), ...state.claims], discriminator: [old.observedAt, c.observedAt] });
  if (stopped || !utc(c.event.startsAt) || c.event.startsAt <= now) return result;
  const sale = verifiedSaleStart(c.onSaleAt, c.event.evidence, c.observedAt);
  if (sale && sale.proof.every(e => proof(e, c.sourceUrl, c.observedAt)) && sale.at > now && Date.parse(sale.at) - Date.parse(now) <= DAY)
    emit("SALE_UPCOMING", { value: sale.at, proof: sale.proof, discriminator: [sale.at] });

  for (const o of c.event.offers.slice(0, 12)) {
    if (!offerId(o.id) || c.event.offers.filter(x => x.id === o.id || normalizeIdentity(x.category) === normalizeIdentity(o.category)).length !== 1 ||
        !o.checkedAt || !within(o.checkedAt, c.observedAt, 2 * MINUTE)) continue;
    const matching = history.filter(h => h.sourceId === c.sourceId && h.sourceUrl === c.sourceUrl && h.occurrenceKey === c.occurrenceKey &&
      h.eventId === c.event.id && h.offerId === o.id && h.category === o.category);
    if (matching.some(h => !utc(h.observedAt) || h.observedAt > c.observedAt)) continue;
    const past = matching.filter(h => h.observedAt < c.observedAt).sort((a,b) => b.observedAt.localeCompare(a.observedAt));
    const previousOffer = past[0];
    // Do not leap over unknown/ambiguous observations; same-time conflicts fail closed.
    if (!previousOffer || previousOffer.direct !== true || previousOffer.complete !== true || past.filter(h => h.observedAt === previousOffer.observedAt).length !== 1) continue;
    const evidence = related(c, o);
    const currentStatus = inventoryProof({ ...o, evidence, at: c.observedAt, url: c.sourceUrl });
    const pastStatus = inventoryProof({ ...previousOffer, at: previousOffer.observedAt, url: c.sourceUrl });
    if (currentStatus && pastStatus) {
      const common = { offer: o.id, oldValue: previousOffer.status, value: o.status, proof: [...pastStatus.claims, ...currentStatus.claims], discriminator: [previousOffer.observedAt, c.observedAt] };
      if (previousOffer.status === "UPCOMING_RELEASE" && o.status === "AVAILABLE_VERIFIED" && pastStatus.starts && pastStatus.starts <= c.observedAt &&
          (!currentStatus.starts || currentStatus.starts === pastStatus.starts))
        emit("SALE_OPEN", { ...common, discriminator: [pastStatus.starts] });
      else if (previousOffer.status === "AVAILABLE_VERIFIED" && o.status === "SOLD_OUT") emit("TICKET_SOLD_OUT", common);
      else if (previousOffer.status === "SOLD_OUT" && o.status === "AVAILABLE_VERIFIED") emit("TICKET_REOPENED", common);
    }
    const currentPrice = priceProof({ ...o, evidence, at: c.observedAt, url: c.sourceUrl });
    const pastPrice = priceProof({ ...previousOffer, at: previousOffer.observedAt, url: c.sourceUrl });
    if (currentPrice && pastPrice && currentPrice.currency === pastPrice.currency && currentPrice.value !== pastPrice.value)
      emit("PRICE_CHANGED", { offer: o.id, oldValue: pastPrice.value, value: currentPrice.value, proof: [...pastPrice.claims, ...currentPrice.claims],
        discriminator: [previousOffer.observedAt, c.observedAt] });
  }
  return result;
}

/** Repository can reuse this policy, but MUST recheck within the enqueue transaction. */
export function recipientEligible(candidate: NotificationCandidate, recipient: RecipientEligibility, now: string): boolean {
  const p = recipient.preferences[candidate.kind];
  if (!utc(now) || !utc(candidate.observedAt) || candidate.observedAt > now || !utc(recipient.expiresAt) || recipient.expiresAt <= now ||
      p?.enabled !== true || !p.updatedAt || !utc(p.updatedAt) || p.updatedAt > candidate.observedAt) return false;
  if (candidate.kind === "ARTIST_CONCERT_NEW") {
    const key = artistKey(candidate.artistName);
    return !!key && recipient.artistFollows.some(f => f.enabled === true && artistKey(f.name) === key && utc(f.updatedAt) && f.updatedAt <= candidate.observedAt);
  }
  const release = candidate.kind === "SALE_UPCOMING" || candidate.kind === "SALE_OPEN";
  return recipient.watches.some(w => w.enabled === true && utc(w.createdAt) && utc(w.updatedAt) &&
    w.createdAt <= candidate.observedAt && w.updatedAt <= candidate.observedAt &&
    (w.eventId === candidate.eventId || (candidate.previousEventId !== null && w.eventId === candidate.previousEventId)) &&
    (candidate.offerId === null || w.offerId === null || w.offerId === candidate.offerId) &&
    (release ? w.notifyRelease === true : w.notifyStatus === true));
}

/** Called by the Lead/C integration after a committed verified observation.
 * No scheduler changes or browser-callable trigger. Repo owns dedupe/fanout. */
export async function processConcertNotices(input: DetectConcertNoticesInput, store: Pick<SmartNotificationStore, "enqueueEligible">) {
  const candidates = detectConcertNotices(input);
  let stored = 0;
  for (const candidate of candidates) stored += await store.enqueueEligible(candidate, input.now);
  return { candidates: candidates.length, stored };
}
