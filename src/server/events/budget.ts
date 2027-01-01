import type { Event, TicketOffer } from "../../contracts/eventlink.ts";

export function withinBudget(event: Event, offer: TicketOffer, cap: number) {
  const { priceMin: min, priceMax: max } = offer;
  if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max) ||
      min < 0 || max < min || max > cap || (max !== 0 && offer.currency !== "VND")) return false;
  return event.evidence.some(e => offer.evidenceIds.includes(e.id) &&
    (e.sourceType === "official_organizer" || e.sourceType === "authorized_seller") &&
    (e.claim === "ticket_offer" || (max === 0 && e.claim === "free_admission")));
}
