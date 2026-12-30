import type { Event } from "../../src/contracts/eventlink.ts";

// Synthetic test records only. Fixed clock, reserved example.test domain.
export const now = "2027-01-01T16:30:00Z";
export const observed = "2027-01-01T16:29:00Z";
export function fixture(id = "fixture-1"): Event {
  return {
    id,
    title: "TEST FIXTURE " + id,
    category: "concert",
    organizer: null,
    startsAt: "2027-01-02T12:00:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venue: "TEST FIXTURE venue",
    city: "Hà Nội",
    country: "VN",
    officialUrl: "https://example.test/event",
    offers: [
      {
        id: "fixture-offer",
        category: "TEST",
        priceMin: 50000,
        priceMax: 90000,
        currency: "VND",
        status: "UNKNOWN",
        bookingUrl: null,
        checkedAt: observed,
        seatingType: "unknown",
        evidenceIds: ["ticket_offer"],
      },
    ],
    accessibility: {
      status: "verified",
      details: "TEST FIXTURE – xe lăn",
      evidenceIds: ["accessibility"],
    },
    evidence: ["event_identity", "ticket_offer", "accessibility"].map(
      (claim) => ({
        id: claim,
        title: "TEST FIXTURE",
        url: "https://example.test/event",
        sourceType: "official_organizer",
        retrievedAt: observed,
        claim,
        excerpt: null,
        limitations: null,
      }),
    ),
  };
}
