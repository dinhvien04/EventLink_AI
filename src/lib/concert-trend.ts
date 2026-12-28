import type { PriceObservation } from "./concerts.ts";
import { safeUrl } from "./format.ts";

type Point = { at: string; amount: number };
type Trend = { currency: string; latest: Point | null; previous: Point | null };

export function hasHistoricalPriceEvidence(o: PriceObservation): boolean {
  return (
    Number.isFinite(Date.parse(o.observedAt)) &&
    o.evidence.some(
      (e) =>
        ["official_organizer", "authorized_seller"].includes(e.sourceType) &&
        !!safeUrl(e.url) &&
        ["ticket_offer", "free_admission"].includes(e.claim) &&
        Number.isFinite(Date.parse(e.retrievedAt)) &&
        Date.parse(e.retrievedAt) <= Date.parse(o.observedAt),
    )
  );
}
function exactPoint(o: PriceObservation): Point | null {
  if (
    o.priceMin === null ||
    o.priceMin !== o.priceMax ||
    !Number.isFinite(o.priceMin) ||
    o.priceMin < 0 ||
    !hasHistoricalPriceEvidence(o)
  )
    return null;
  return { at: o.observedAt, amount: o.priceMin };
}

/** One exact event/offer history (validated before use). Summarize the latest
 * row in each currency; compare only the immediate chronological predecessor,
 * never skip missing, range, unsupported or differently denominated prices. */
export function summarizeConcertHistory(
  observations: PriceObservation[],
): Trend[] {
  const byCurrency = new Map<string, Trend>();
  observations.forEach((o, i) => {
    if (!o.currency || !/^[A-Z]{3}$/.test(o.currency)) return;
    const latest = exactPoint(o);
    const prior = observations[i - 1];
    const previous =
      latest &&
      prior?.currency === o.currency &&
      Date.parse(prior.observedAt) < Date.parse(o.observedAt)
        ? exactPoint(prior)
        : null;
    byCurrency.set(o.currency, { currency: o.currency, latest, previous });
  });
  return [...byCurrency.values()];
}
