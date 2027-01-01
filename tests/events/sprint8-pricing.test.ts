import assert from "node:assert/strict";
import { test } from "node:test";
import { extractEvents } from "../../src/server/events/extraction.ts";
import { withinBudget } from "../../src/server/events/budget.ts";
import { fixtureEvent, fixturePage, FIXTURE_NOW } from "./fixtures.ts";

// Synthetic HTML and JSON-LD only. No real schedules, sellers or seats.
const tier = { "@type": "Offer", name: "GA", priceCurrency: "VND" };
function extract(offers: unknown, trusted = true) {
  return extractEvents(
    fixturePage(fixtureEvent({ "@type": "MusicEvent", offers })),
    { sourceType: () => (trusted ? "authorized_seller" : "secondary") },
    FIXTURE_NOW,
    true,
  )[0];
}
for (const price of [499999, 500000, 500001])
  test("strict 500k budget at " + price, () => {
    const { event } = extract({
      ...tier,
      priceSpecification: { "@type": "UnitPriceSpecification", price },
    });
    assert.equal(event.offers[0].priceMax, price);
    assert.equal(withinBudget(event, event.offers[0], 499999), price < 500000);
  });
test("aggregate tiers keep the old ID and do not inherit availability", () => {
  const parent = {
    ...tier,
    "@type": "AggregateOffer",
    name: "Admission",
    lowPrice: 499999,
    highPrice: 900000,
    availability: "InStock",
  };
  const { event } = extract({
    ...parent,
    offers: [
      { ...tier, name: "GA vé đứng", price: "499.999" },
      { ...tier, name: "VIP vé ngồi", price: "900,000" },
    ],
  });
  assert.equal(event.offers[0].id, extract(parent).event.offers[0].id);
  assert.deepEqual(
    event.offers.map((o) => [o.seatingType, o.priceMin, o.status]),
    [
      ["unknown", 499999, "UNKNOWN"],
      ["standing", 499999, "UNKNOWN"],
      ["seated", 900000, "UNKNOWN"],
    ],
  );
});
test("explicit zero and missing, malformed or conflicting prices stay distinct", () => {
  for (const row of [
    {},
    { price: "0.000" },
    { price: "1,000.00" },
    { price: "500k" },
    {
      price: 0,
      priceSpecification: { "@type": "PriceSpecification", price: 49 },
    },
    { priceSpecification: [{ price: 0 }, { price: 800 }] },
    {
      priceSpecification: {
        "@type": "PriceSpecification",
        price: 0,
        priceCurrency: "USD",
      },
    },
    {
      priceSpecification: {
        "@type": "PriceSpecification",
        price: 0,
        validThrough: "2020-01-01",
      },
    },
  ]) {
    const { event } = extract({ ...tier, ...row });
    assert.equal(event.offers[0].priceMin, null);
    assert.equal(withinBudget(event, event.offers[0], 0), false);
  }
  const { event } = extract({ ...tier, price: 0 });
  assert.ok(withinBudget(event, event.offers[0], 0));
  assert.equal(event.offers[0].status, "UNKNOWN");
  assert.equal(
    extract({ ...tier, price: 0 }, false).event.offers[0].priceMin,
    null,
  );
});
test("expired or future price evidence cannot qualify a GA tier", () => {
  for (const dates of [
    { priceValidUntil: "2026-12-01" },
    { validFrom: "2028-01-01T00:00:00+07:00" },
    { validThrough: "invalid" },
  ]) {
    const { event } = extract({ ...tier, ...dates, price: 499999 });
    assert.equal(event.offers[0].priceMax, null);
    assert.equal(withinBudget(event, event.offers[0], 499999), false);
  }
});
