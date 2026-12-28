import { test } from "node:test";
import { strict as assert } from "node:assert";
import type {
  Event,
  Evidence,
  TicketOffer,
} from "../../src/contracts/eventlink.ts";
import {
  concertPath,
  concertHistoryPath,
  isConcertPage,
  isConcertHistoryFor,
  currentConcertOffer,
  officialSellerUrl,
  concertAgenda,
  vietnamDay,
} from "../../src/lib/concerts.ts";
const now = Date.parse("2026-12-28T04:00:00Z"),
  ts = new Date(now - 30000).toISOString();
const url = "https://example.test/ticket";
const source: Evidence = {
  id: "source",
  url,
  title: "TEST FIXTURE",
  sourceType: "authorized_seller",
  retrievedAt: ts,
  claim: "ticket_offer",
  excerpt: null,
  limitations: null,
};
const status: Evidence = { ...source, id: "status", claim: "ticket_status" };
const offer: TicketOffer = {
  id: "offer",
  category: "TEST FIXTURE",
  seatingType: "seated",
  priceMin: 100000,
  priceMax: 200000,
  currency: "VND",
  status: "AVAILABLE_VERIFIED",
  bookingUrl: url,
  checkedAt: ts,
  evidenceIds: [source.id, status.id],
};
const event: Event = {
  id: "event-fixture",
  title: "TEST FIXTURE",
  category: "concert",
  organizer: null,
  startsAt: "2027-01-03T20:00:00Z",
  endsAt: null,
  timezone: "Asia/Ho_Chi_Minh",
  venue: null,
  city: "Hà Nội",
  country: "VN",
  officialUrl: null,
  offers: [offer],
  accessibility: { status: "unknown", details: null, evidenceIds: [] },
  evidence: [source, status],
};
const item = {
  event,
  artistNames: ["TEST FIXTURE artist"],
  onSaleAt: null,
  lastSyncedAt: ts,
};
const page = {
  items: [item],
  nextCursor: "opaque+/=",
  lastSuccessfulSyncAt: ts,
};
test("catalog requests encode opaque cursor and all agreed filters; history scopes event and offer", () => {
  const path = new URL(
    concertPath(
      { keyword: "A&B", city: "Hà Nội", from: "2027-01-01", to: "2027-02-01" },
      "x+/=",
    ),
    "https://example.test",
  );
  assert.equal(path.pathname, "/api/concerts");
  assert.equal(path.searchParams.get("limit"), "20");
  assert.equal(path.searchParams.get("keyword"), "A&B");
  assert.equal(path.searchParams.get("city"), "Hà Nội");
  assert.equal(path.searchParams.get("from"), "2027-01-01");
  assert.equal(path.searchParams.get("to"), "2027-02-01");
  assert.equal(path.searchParams.get("cursor"), "x+/=");
  assert.equal(
    concertHistoryPath("a/b", "x+y"),
    "/api/concerts/a%2Fb/history?offerId=x%2By",
  );
});
test("catalog and price history enforce response shape, identities, chronology and nulls", () => {
  assert.ok(isConcertPage(page));
  assert.ok(
    isConcertPage({
      ...page,
      items: [{ ...item, artistNames: null, onSaleAt: undefined }],
    }),
  );
  assert.ok(isConcertPage({ ...page, items: [{ event, lastSyncedAt: null }] }));
  assert.ok(
    isConcertPage({
      ...page,
      items: [{ ...item, artistNames: [], onSaleAt: null, lastSyncedAt: null }],
      lastSuccessfulSyncAt: null,
      nextCursor: null,
    }),
  );
  assert.equal(
    isConcertPage({ ...page, items: [{ ...item, onSaleAt: "soon" }] }),
    false,
  );
  assert.equal(
    isConcertPage({ ...page, items: [{ ...item, artistNames: [12] }] }),
    false,
  );
  assert.equal(isConcertPage({ ...page, items: [item, item] }), false);
  const obs = {
    observedAt: ts,
    priceMin: null,
    priceMax: null,
    currency: null,
    status: "UNKNOWN",
    evidence: [],
  };
  const result = { eventId: event.id, offerId: offer.id, observations: [obs] };
  assert.ok(isConcertHistoryFor(event.id, offer.id)(result));
  assert.equal(isConcertHistoryFor(event.id, "other")(result), false);
  assert.equal(
    isConcertHistoryFor(
      event.id,
      offer.id,
    )({ ...result, observations: [{ ...obs, priceMin: -10 }] }),
    false,
  );
  assert.equal(
    isConcertHistoryFor(
      event.id,
      offer.id,
    )({
      ...result,
      observations: [{ ...obs, observedAt: "2027-01-01T00:00:00Z" }, obs],
    }),
    false,
  );
});
test("only fresh linked authoritative evidence supports current price, availability and official seller link", () => {
  assert.equal(
    currentConcertOffer(offer, event.evidence, now).status,
    "AVAILABLE_VERIFIED",
  );
  assert.equal(
    currentConcertOffer(offer, event.evidence, now).priceMin,
    100000,
  );
  assert.equal(officialSellerUrl(offer, event.evidence, now), url);
  assert.equal(
    currentConcertOffer(offer, event.evidence, now + 180000).status,
    "UNKNOWN",
  );
  assert.equal(
    currentConcertOffer(offer, event.evidence, now + 7 * 3600000).priceMin,
    null,
  );
  assert.equal(
    officialSellerUrl(offer, event.evidence, now + 7 * 3600000),
    null,
  );
  assert.equal(
    officialSellerUrl(
      { ...offer, bookingUrl: "https://untrusted.test/" },
      event.evidence,
      now,
    ),
    null,
  );
  assert.equal(
    officialSellerUrl({ ...offer, evidenceIds: [] }, event.evidence, now),
    null,
  );
  assert.equal(
    currentConcertOffer(offer, [{ ...source, sourceType: "secondary" }], now)
      .priceMin,
    null,
  );
  assert.equal(
    currentConcertOffer({ ...offer, checkedAt: null }, event.evidence, now)
      .status,
    "UNKNOWN",
  );
});
test("agenda sorts separate performance and sale dates; null dates are last and Vietnam local day crosses UTC midnight", () => {
  const entries = concertAgenda([
    { ...item, onSaleAt: "2027-01-01T08:00:00Z" },
    { ...item, event: { ...event, id: "unknown", startsAt: null } },
  ]);
  assert.deepEqual(
    entries.map((e) => e.kind),
    ["sale", "performance", "performance", "sale"],
  );
  assert.equal(entries[2].at, null);
  assert.equal(vietnamDay(event.startsAt!), "2027-01-04");
});
