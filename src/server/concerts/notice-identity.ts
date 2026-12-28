import type { Evidence, TicketOffer } from "../../contracts/eventlink.ts";
import { configuredTrust, parseConcertInstant, stableId, trusted, type TrustPolicy } from "../events/extraction.ts";
import { checkedUrl } from "../search/reader.ts";
import { canonicalUrl } from "../search/url.ts";
import type { ConcertObservation } from "./collector.ts";
import { concertArtistFollowKey, isConcertLifecycle, occurrencePropertyId, occurrenceValue, type ConcertLifecycle } from "./identity-primitives.ts";

/** Not a runtime source registry. C/Lead must supply an explicitly approved
 * contract from trusted configuration; nothing is approved by default.
 * The field must be a stable INDIVIDUAL showing ID across schedule changes,
 * not a tour, series, page slug, or arbitrary publisher string.
 */
export interface ApprovedOccurrenceContract {
  sourceId: string;
  sourceUrl: string;
  propertyId: string;
}
export interface NoticeIdentity {
  sourceId: string;
  sourceUrl: string;
  occurrenceKey: string;
  eventId: string;
  artistKeys: { key: string; name: string }[];
  offers: { offerId: string; category: string }[];
  lifecycle: ConcertLifecycle | null;
  occurrenceEvidenceId: string;
}
const identifierPattern = /^identifier\.propertyID=([A-Za-z0-9_.:-]{1,80}); value=([A-Za-z0-9_.:-]{1,120})$/;

/**
 * Pure server-only boundary for a committed complete collector observation.
 * Lead/C owns durable firstSeenAt, immutable prior history, permission,
 * consent, dedupe, and notification fan-out. Never call from public JSON.
 * Null means do not run smart notification correlation.
 */
export function verifiedNoticeIdentity(
  sourceId: string,
  item: ConcertObservation,
  complete: boolean,
  approval: ApprovedOccurrenceContract | undefined,
  trust: TrustPolicy = configuredTrust(),
): NoticeIdentity | null {
  if (!approval || complete !== true || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(sourceId) ||
      approval.sourceId !== sourceId || !occurrencePropertyId(approval.propertyId) ||
      item.provenance?.direct !== true || item.provenance.sourceUrl !== approval.sourceUrl ||
      item.event.officialUrl !== approval.sourceUrl || item.event.category !== "concert" ||
      !/^event_[a-f0-9]{24}$/.test(item.event.id) ||
      item.event.offers.length > 12 || item.artistNames.length > 12 ||
      parseConcertInstant(item.observedAt) !== item.observedAt ||
      parseConcertInstant(item.event.startsAt) !== item.event.startsAt || !item.event.startsAt ||
      !approval.sourceUrl.startsWith("https://") || canonicalUrl(approval.sourceUrl) !== approval.sourceUrl ||
      !trusted(trust.sourceType(approval.sourceUrl))) return null;
  try { checkedUrl(approval.sourceUrl); } catch { return null; }
  const evidence = item.event.evidence;
  if (evidence.length > 40 || new Set(evidence.map(e => e.id)).size !== evidence.length) return null;
  const proof = (e: Evidence) => e.url === approval.sourceUrl &&
    e.sourceType === trust.sourceType(approval.sourceUrl) && trusted(e.sourceType) &&
    e.retrievedAt === item.observedAt;
  if (!evidence.some(e => e.claim === "official_source" && proof(e))) return null;
  const identity = evidence.filter(e => e.claim === "event_identity");
  const prefix = "name=" + item.event.title + "; startDate=";
  if (identity.length !== 1 || !proof(identity[0]) || !identity[0].excerpt?.startsWith(prefix)) return null;
  const [date, ...tail] = identity[0].excerpt.slice(prefix.length).split("; ");
  if (parseConcertInstant(date) !== item.event.startsAt ||
      (tail.length !== 0 && (tail.length !== 1 || !tail[0].startsWith("endDate=")))) return null;
  const claims = evidence.filter(e => e.claim === "concert_occurrence_identifier");
  if (claims.length !== 1 || !proof(claims[0])) return null;
  const match = identifierPattern.exec(claims[0].excerpt ?? "");
  if (!match || match[1] !== approval.propertyId || !occurrenceValue(match[2])) return null;
  const occurrenceKey = stableId("occurrence", sourceId, approval.sourceUrl, match[1], match[2]);

  const artistClaims = evidence.filter(e => e.claim === "artist_names");
  const keys = item.artistNames.map(name => ({ key: concertArtistFollowKey(name), name }));
  const artistKeys = keys.length <= 12 && keys.every(k => k.key) &&
    new Set(keys.map(k => k.key)).size === keys.length &&
    artistClaims.length === 1 && proof(artistClaims[0]) &&
    artistClaims[0].excerpt === "performer.name=" + item.artistNames.join("; ")
    ? keys as { key: string; name: string }[] : [];

  const lifecycleClaims = evidence.filter(e => e.claim === "event_lifecycle");
  let lifecycle: ConcertLifecycle | null = null;
  if (lifecycleClaims.length) {
    const state = lifecycleClaims[0].excerpt?.match(/^eventStatus=([A-Za-z]+)$/)?.[1];
    if (lifecycleClaims.length !== 1 || !proof(lifecycleClaims[0]) || !isConcertLifecycle(state)) return null;
    lifecycle = state;
  }
  // Refuse a mismatched event-state assertion anywhere in a linked offer/closure claim.
  for (const e of evidence) {
    if (!["ticket_status", "event_closed"].includes(e.claim) || !e.excerpt?.includes("eventStatus=")) continue;
    const values = [...e.excerpt.matchAll(/(?:^|; )eventStatus=(?:https?:\/\/schema\.org\/)?([A-Za-z]+)(?=; |$)/g)].map(m => m[1]);
    if (!proof(e) || !values.length || values.some(v => v !== "unspecified" && v !== lifecycle)) return null;
  }
  function exactOffer(o: TicketOffer): boolean {
    const key = concertArtistFollowKey(o.category);
    if (!key || !/^offer_[a-f0-9]{24}$/.test(o.id) || key === "unspecified ticket" ||
        item.event.offers.filter(other => other.id === o.id || concertArtistFollowKey(other.category) === key).length !== 1 ||
        o.checkedAt !== item.observedAt) return false;
    const related = evidence.filter(e => o.evidenceIds.includes(e.id) && e.claim === "ticket_offer");
    return related.length === 1 && proof(related[0]) &&
      (related[0].excerpt === "category=" + o.category || related[0].excerpt?.startsWith("category=" + o.category + "; ")) === true;
  }
  return {
    sourceId, sourceUrl: approval.sourceUrl, occurrenceKey, eventId: item.event.id,
    artistKeys, offers: item.event.offers.filter(exactOffer).map(o => ({ offerId: o.id, category: o.category })),
    lifecycle, occurrenceEvidenceId: claims[0].id,
  };
}
