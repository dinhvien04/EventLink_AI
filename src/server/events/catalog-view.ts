import type {
  Event,
  Evidence,
  TicketOffer,
  TicketStatus,
} from "../../contracts/eventlink.ts";
import { authoritative, currentCatalogAuthority, fresh, type CatalogEvent } from "../db/catalog.ts";
import type { TrustPolicy } from "./extraction.ts";
import { isManualScheduleUrl,isReviewedSecondaryScheduleUrl,manualCatalogTrust } from "./manual-catalog-trust.ts";
import { canonicalUrl } from "../search/url.ts";

const STATUS_MAX_AGE = 2 * 60_000;
const DETAIL_MAX_AGE = 6 * 60 * 60_000;

function statusClaimMatches(status: TicketStatus, claim: string): boolean {
  if (claim === "ticket_status") return status !== "UNKNOWN";
  if (claim === "registration_status") {
    return ["ON_SALE_UNVERIFIED", "SOLD_OUT", "CLOSED_OR_ENDED"].includes(
      status,
    );
  }
  return claim === "event_closed" && status === "CLOSED_OR_ENDED";
}

/** Read-only, explicit public projection of C's persisted catalog. This is a
 * historical snapshot, not an inventory refresh; do not serialize internal
 * offer flags/last-observed status, reconstruct absent fields, or fetch URLs.
 */
export function publicCatalogEvent(raw: CatalogEvent, now: string, trust: TrustPolicy = manualCatalogTrust()): Event {
  const catalog = currentCatalogAuthority(raw, trust);
  // The storage reference is an exact reviewed news article, not an official
  // event/booking URL. Never propagate it into official verification or watches.
  const secondary = isReviewedSecondaryScheduleUrl(raw.officialUrl);
  if (secondary) {
    catalog.evidence = raw.evidence.filter(e=>e.sourceType==="secondary"&&e.claim==="event_identity"&&e.url===raw.officialUrl);
    catalog.officialUrl = null;
    catalog.organizer = null;
    catalog.offers = [];
    catalog.accessibility = {status:"unknown",details:null,evidenceIds:[]};
  }
  const manualOnly = isManualScheduleUrl(catalog.officialUrl);
  if (manualOnly) {
    catalog.evidence = catalog.evidence.filter(e=>e.claim==="event_identity"&&e.url===catalog.officialUrl);
    catalog.offers = [];
    catalog.accessibility = {status:"unknown",details:null,evidenceIds:[]};
  }
  const evidence: Evidence[] = catalog.evidence.flatMap((entry) => {
    const url = canonicalUrl(entry.url);
    if (
      !url ||
      !Number.isFinite(Date.parse(entry.retrievedAt)) ||
      Date.parse(entry.retrievedAt) > Date.parse(now)
    )
      return [];
    return [
      {
        id: entry.id,
        url,
        title: entry.title,
        sourceType: entry.sourceType,
        retrievedAt: entry.retrievedAt,
        claim: entry.claim,
        excerpt: entry.excerpt,
        limitations: entry.limitations,
      },
    ];
  });
  const byId = new Map(evidence.map((entry) => [entry.id, entry]));
  const referenced = (ids: string[]) =>
    [...new Set(ids)].filter((id) => byId.has(id));
  const hasCurrentClaim = (
    ids: string[],
    maxAge: number,
    matches: (entry: Evidence) => boolean,
  ) =>
    ids.some((id) => {
      const entry = byId.get(id);
      return (
        !!entry &&
        authoritative(entry.sourceType) &&
        fresh(entry.retrievedAt, now, maxAge) &&
        matches(entry)
      );
    });
  const officialUrl = canonicalUrl(catalog.officialUrl);
  const reviewedOfficialUrl =
    officialUrl &&
    evidence.some(
      (entry) => entry.url === officialUrl && authoritative(entry.sourceType),
    )
      ? officialUrl
      : null;
  // C's cold-start guard requires every recorded reviewed corroborating source to be
  // refreshed. The public snapshot must not pretend that historical sources agree.
  const relatedUrls = [
    ...new Set(
      evidence
        .filter((entry) => authoritative(entry.sourceType))
        .map((entry) => entry.url),
    ),
  ].filter((url) => url !== reviewedOfficialUrl);
  const offers: TicketOffer[] = catalog.offers.map((offer) => {
    const evidenceIds = referenced(offer.evidenceIds);
    const priceCurrent =
      offer.priceSourceAvailable &&
      fresh(offer.checkedAt, now, DETAIL_MAX_AGE) &&
      hasCurrentClaim(evidenceIds, DETAIL_MAX_AGE, (entry) =>
        ["ticket_offer", "free_admission"].includes(entry.claim),
      );
    const statusCurrent =
      offer.status !== "UNKNOWN" &&
      fresh(offer.checkedAt, now, STATUS_MAX_AGE) &&
      hasCurrentClaim(evidenceIds, STATUS_MAX_AGE, (entry) =>
        statusClaimMatches(offer.status, entry.claim),
      ) &&
      relatedUrls.every((url) =>
        hasCurrentClaim(
          evidenceIds,
          STATUS_MAX_AGE,
          (entry) =>
            entry.url === url && statusClaimMatches(offer.status, entry.claim),
        ),
      );
    return {
      id: offer.id,
      category: offer.category,
      seatingType: offer.seatingType,
      priceMin: priceCurrent ? offer.priceMin : null,
      priceMax: priceCurrent ? offer.priceMax : null,
      currency: priceCurrent ? offer.currency : null,
      status: statusCurrent ? offer.status : "UNKNOWN",
      bookingUrl: canonicalUrl(offer.bookingUrl),
      // The last observation time is useful even when the status is unknown.
      checkedAt:
        offer.checkedAt && fresh(offer.checkedAt, now, Number.POSITIVE_INFINITY)
          ? offer.checkedAt
          : null,
      evidenceIds,
      explanation: statusCurrent
        ? "Persisted source observation, not a live inventory refresh. Recheck before acting."
        : "Current ticket status is not established by fresh authoritative catalog evidence. Recheck before acting.",
    };
  });
  const accessIds = referenced(catalog.accessibility.evidenceIds);
  const accessCurrent =
    catalog.accessibility.status === "verified" &&
    !!catalog.accessibility.details &&
    hasCurrentClaim(
      accessIds,
      DETAIL_MAX_AGE,
      (entry) => entry.claim === "accessibility",
    );
  return {
    id: catalog.id,
    title: catalog.title,
    category: catalog.category,
    organizer: catalog.organizer,
    startsAt: catalog.startsAt,
    endsAt: catalog.endsAt,
    timezone: catalog.timezone,
    venue: catalog.venue,
    city: catalog.city,
    country: catalog.country,
    officialUrl: reviewedOfficialUrl,
    offers,
    accessibility: accessCurrent
      ? {
          status: "verified",
          details: catalog.accessibility.details,
          evidenceIds: accessIds,
        }
      : { status: "unknown", details: null, evidenceIds: [] },
    evidence,
    // C's current storage does not persist these optional Event fields.
    registrationConditions: null,
    description: null,
  };
}
