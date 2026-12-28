import { test } from "node:test";
import assert from "node:assert/strict";
import { collectConcertBatch } from "../../src/server/concerts/collector.ts";
import { configuredTrust, extractEvents } from "../../src/server/events/extraction.ts";
import type { Page, PageReader } from "../../src/server/search/reader.ts";
import { FIXTURE_NOW, FIXTURE_TIME, fixtureEvent, fixturePage } from "./fixtures.ts";

// R3-B1/B2: no provider calls; exact reviewed synthetic origin and fixed clock.
const root = "https://sale-window.fixture.example.org";
const url = root + "/events/synthetic";
const trust = configuredTrust({ EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: new URL(url).hostname });
const offer = (overrides: Record<string, unknown> = {}) => ({
  "@type": "Offer",
  name: "SYNTHETIC General",
  sku: "synthetic-general",
  availability: "InStock",
  price: 100_000,
  priceCurrency: "VND",
  ...overrides,
});
const page = (offers: unknown, at = url) => fixturePage(fixtureEvent({
  "@type": "MusicEvent", name: "SYNTHETIC Sale Window Concert", offers,
}), at);

async function collect(pages: Record<string, Page>, sourceUrl = url, kind: "event" | "listing" = "event") {
  const reader: PageReader = async (requested, budget, binding) => {
    assert.equal(binding, requested);
    budget.useRead();
    assert.ok(pages[requested], "unexpected fixture read");
    return pages[requested];
  };
  return collectConcertBatch({ id: "synthetic-sale-window", url: sourceUrl, kind }, {
    now: FIXTURE_TIME, maxPages: 4, deadlineMs: 5_000, reader, trust,
  });
}

test("R3-B1: explicit impossible sale end never verifies stock", async () => {
  const p = page(offer({ availabilityEnds: "2026-02-30T12:00:00+07:00" }));
  const r = await collect({ [url]: p });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("INVALID_OFFER_SALE_BOUNDARY"));
  assert.equal(r.items[0].onSaleAt, null);
  assert.ok(!r.items[0].event.evidence.some(e => e.claim === "ticket_sale_start"));
});

test("R3-B2: precise release start with impossible end cannot produce sale metadata", async () => {
  const p = page(offer({
    availability: undefined,
    availabilityStarts: "2026-12-29T12:00:00+07:00",
    availabilityEnds: "2026-12-32T12:00:00+07:00",
  }));
  const r = await collect({ [url]: p });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].onSaleAt, null);
  assert.ok(!r.items[0].event.evidence.some(e => e.claim === "ticket_sale_start"));
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("INVALID_OFFER_SALE_BOUNDARY"));
});

test("supplied malformed or ambiguous boundaries are partial, including date-only, missing timezone and invalid offsets", async () => {
  for (const [label, boundary] of [
    ["invalid calendar start", { availabilityStarts: "2026-02-30T12:00:00+07:00" }],
    ["rolled-over hour", { availabilityEnds: "2026-12-29T24:00:00+07:00" }],
    ["offset above +14", { availabilityEnds: "2026-12-29T12:00:00+14:30" }],
    ["invalid offset minutes", { availabilityStarts: "2026-12-27T12:00:00+07:60" }],
    ["unknown offset", { availabilityStarts: "2026-12-27T12:00:00-00:00" }],
    ["date-only", { availabilityStarts: "2026-12-27" }],
    ["local time without explicit zone", { availabilityEnds: "2026-12-29T12:00:00" }],
    ["explicit null", { availabilityEnds: null }],
    ["empty", { availabilityStarts: "" }],
  ] as const) {
    const r = await collect({ [url]: page(offer(boundary)) });
    assert.equal(r.items.length, 1, label);
    assert.equal(r.items[0].event.offers[0].status, "UNKNOWN", label);
    assert.equal(r.items[0].onSaleAt, null, label);
    assert.ok(!r.items[0].event.evidence.some(e => e.claim === "ticket_sale_start"), label);
    assert.equal(r.complete, false, label);
    assert.deepEqual(r.warnings, ["INVALID_OFFER_SALE_BOUNDARY"], label);
  }
});

test("optional omissions and valid windows retain stock and canonical UTC sale evidence", async () => {
  const start = "2026-12-27T12:00:00+07:00";
  const end = "2026-12-29T12:00:00+07:00";
  for (const [boundary, status, saleAt] of [
    [{}, "AVAILABLE_VERIFIED", null],
    [{ availabilityEnds: end }, "AVAILABLE_VERIFIED", null],
    [{ availabilityStarts: start }, "AVAILABLE_VERIFIED", "2026-12-27T05:00:00.000Z"],
    [{ availabilityStarts: start, availabilityEnds: end, availability: undefined },
      "ON_SALE_UNVERIFIED", "2026-12-27T05:00:00.000Z"],
    [{ availabilityStarts: "2026-12-29T12:00:00+07:00", availability: undefined },
      "UPCOMING_RELEASE", "2026-12-29T05:00:00.000Z"],
  ] as const) {
    const r = await collect({ [url]: page(offer(boundary)) });
    assert.equal(r.complete, true);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.items[0].event.offers[0].status, status);
    assert.equal(r.items[0].onSaleAt, saleAt);
    const evidence = r.items[0].event.evidence.filter(e => e.claim === "ticket_sale_start");
    assert.equal(evidence.length, saleAt === null ? 0 : 1);
    if (saleAt) {
      assert.equal(evidence[0].excerpt, "Offer.availabilityStarts=" + saleAt);
      assert.equal(evidence[0].url, url);
      assert.equal(evidence[0].retrievedAt, FIXTURE_TIME);
    }
  }
});

test("zero-length sale window is ambiguous rather than a release instant", async () => {
  const instant = "2026-12-29T12:00:00+07:00";
  const r = await collect({ [url]: page(offer({
    availability: undefined, availabilityStarts: instant, availabilityEnds: instant,
  })) });
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("CONFLICTING_OFFER_STATUS"));
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
  assert.equal(r.items[0].onSaleAt, null);
  assert.ok(!r.items[0].event.evidence.some(e => e.claim === "ticket_sale_start"));
});

test("mixed valid and malformed offer windows do not assert common release metadata; equivalent valid offsets do", () => {
  const start = "2026-12-27T12:00:00+07:00";
  const first = offer({ availabilityStarts: start });
  const vip = offer({ name: "SYNTHETIC VIP", sku: "synthetic-vip", availabilityStarts: "2026-12-27T05:00:00Z" });
  const invalid = page([first, { ...vip, availabilityEnds: "2026-02-30T12:00:00+07:00" }]);
  const diagnostics = new Set<string>();
  const [bad] = extractEvents(invalid, trust, FIXTURE_NOW, true, diagnostics);
  assert.equal(bad.event.offers[0].status, "AVAILABLE_VERIFIED");
  assert.equal(bad.event.offers[1].status, "UNKNOWN");
  assert.equal(bad.concertDetails?.onSaleAt, null);
  assert.ok(!bad.event.evidence.some(e => e.claim === "ticket_sale_start"));
  assert.deepEqual([...diagnostics], ["INVALID_OFFER_SALE_BOUNDARY"]);
  const [good] = extractEvents(page([first, vip]), trust, FIXTURE_NOW, true);
  assert.equal(good.concertDetails?.onSaleAt, "2026-12-27T05:00:00.000Z");
  assert.equal(good.event.evidence.find(e => e.claim === "ticket_sale_start")?.excerpt,
    "Offer.availabilityStarts=2026-12-27T05:00:00.000Z");
});

test("ordinary search and non-concert verification retain legacy behavior", () => {
  for (const type of ["MusicEvent", "EducationEvent"]) {
    const p = fixturePage(fixtureEvent({
      "@type": type, offers: offer({ availabilityEnds: "2026-02-30T12:00:00+07:00" }),
    }), url);
    const [ordinary] = extractEvents(p, trust, FIXTURE_NOW);
    assert.equal(ordinary.event.offers[0].status, "AVAILABLE_VERIFIED");
    assert.equal(ordinary.concertDetails, undefined);
    assert.ok(!ordinary.event.evidence.some(e => e.claim === "ticket_sale_start"));
  }
});

test("duplicate page observations cannot reintroduce sale evidence suppressed by an invalid explicit window", async () => {
  const listing = root + "/season.json";
  const second = root + "/events/synthetic-secondary";
  const start = "2026-12-27T12:00:00+07:00";
  const r = await collect({
    [listing]: fixturePage({
      "@type": "EventSeries",
      subEvent: [{ "@type": "MusicEvent", url }, { "@type": "MusicEvent", url: second }],
    }, listing),
    [url]: page(offer({ availabilityStarts: start })),
    [second]: page(offer({ availabilityStarts: start, availabilityEnds: "2026-02-30T12:00:00+07:00" }), second),
  }, listing, "listing");
  assert.equal(r.items.length, 1);
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("INVALID_OFFER_SALE_BOUNDARY"));
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
  assert.equal(r.items[0].onSaleAt, null);
  assert.ok(!r.items[0].event.evidence.some(e => e.claim === "ticket_sale_start"));
});
