import type { Page } from "../../src/server/search/reader.ts";
/** SYNTHETIC EVENT FIXTURES, not real events, prices, tickets, providers, or venue accessibility. */
export const FIXTURE_TIME = "2026-12-28T02:00:00.000Z";
export const FIXTURE_NOW = Date.parse(FIXTURE_TIME);
export const official = "https://organizer.fixture.example.org/event";
export const seller = "https://seller.fixture.example.org/event";
export const untrusted = "https://untrusted.fixture.example.org/event";
export function fixtureEvent(overrides: Record<string, unknown> = {}) {
  return {
    "@context": "https://schema.org",
    "@type": "EducationEvent",
    name: "SYNTHETIC FIXTURE: Workshop cộng đồng",
    startDate: "2027-01-10T10:00:00+07:00",
    endDate: "2027-01-10T12:00:00+07:00",
    organizer: { name: "Synthetic organizer" },
    location: {
      "@type": "Place",
      name: "Synthetic hall",
      address: { addressLocality: "Hà Nội", addressCountry: "VN" },
    },
    offers: {
      "@type": "Offer",
      name: "General registration",
      price: 0,
      priceCurrency: "VND",
      availability: "https://schema.org/InStock",
    },
    ...overrides,
  };
}
export function fixturePage(
  data: unknown = fixtureEvent(),
  url = official,
  retrievedAt = FIXTURE_TIME,
  visible = "Synthetic fixture only.",
): Page {
  return {
    url,
    retrievedAt,
    contentType: "text/html",
    content: `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>${visible}</body></html>`,
  };
}
