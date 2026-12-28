import { test } from "node:test";
import assert from "node:assert/strict";
import { collectConcertBatch, type ConcertObservation } from "../../src/server/concerts/collector.ts";
import { concertArtistFollowKey } from "../../src/server/concerts/identity-primitives.ts";
import { verifiedNoticeIdentity, type ApprovedOccurrenceContract } from "../../src/server/concerts/notice-identity.ts";
import { configuredTrust, extractEvents } from "../../src/server/events/extraction.ts";
import { FIXTURE_TIME, FIXTURE_NOW, fixtureEvent, fixturePage } from "./fixtures.ts";
import type { Page, PageReader } from "../../src/server/search/reader.ts";

// SYNTHETIC identifiers, names, observations and approval contract, no real source.
const origin = "https://identity.fixture.example.org";
const url = origin + "/concert/synthetic";
const sourceId = "synthetic-notice";
const trust = configuredTrust({ EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: new URL(origin).hostname });
const approval: ApprovedOccurrenceContract = { sourceId, sourceUrl: url, propertyId: "synthetic-showing-id" };
const identifier = (value = "Showing-001") => ({ "@type": "PropertyValue", propertyID: approval.propertyId, value });
const offer = (overrides: Record<string, unknown> = {}) => ({
  "@type": "Offer", name: "SYNTHETIC Vé A", sku: "synthetic-a",
  price: 100_000, priceCurrency: "VND", availability: "InStock", ...overrides,
});
const concert = (overrides: Record<string, unknown> = {}) => fixtureEvent({
  "@type": "MusicEvent", name: "SYNTHETIC Concert",
  identifier: identifier(), eventStatus: "https://schema.org/EventScheduled",
  performer: [{ "@type": "Person", name: "Hòa" }, { "@type": "Person", name: "Hoa" }, { "@type": "Person", name: "HOÀ" }],
  offers: offer(), ...overrides,
});
async function collect(data: unknown, options: { pageUrl?: string; kind?: "event" | "listing"; at?: string; id?: string } = {}) {
  const pageUrl = options.pageUrl ?? url, at = options.at ?? FIXTURE_TIME;
  const p = fixturePage(data, pageUrl, at);
  const reader: PageReader = async (requested, budget, binding) => {
    assert.equal(requested, pageUrl); assert.equal(binding, requested);
    budget.useRead();
    return p;
  };
  return collectConcertBatch({ id: options.id ?? sourceId, url: pageUrl, kind: options.kind ?? "event" }, {
    now: at, maxPages: 2, deadlineMs: 5000, reader, trust,
  });
}
const resolve = (item: ConcertObservation, complete = true, contract: ApprovedOccurrenceContract | undefined = approval) =>
  verifiedNoticeIdentity(sourceId, item, complete, contract, trust);

test("durable approved showing ID survives reschedule without altering existing event/offer IDs", async () => {
  const before = await collect(concert());
  const after = await collect(concert({
    startDate: "2027-01-11T10:00:00+07:00", endDate: "2027-01-11T12:00:00+07:00",
    eventStatus: "https://schema.org/EventRescheduled",
  }), { at: "2026-12-28T02:01:00.000Z" });
  assert.equal(before.complete, true); assert.equal(after.complete, true);
  const first = resolve(before.items[0])!, second = resolve(after.items[0])!;
  assert.ok(first && second);
  assert.match(first.occurrenceKey, /^occurrence_[a-f0-9]{24}$/);
  assert.equal(first.occurrenceKey, second.occurrenceKey);
  assert.notEqual(first.eventId, second.eventId);
  assert.notEqual(first.offers[0].offerId, second.offers[0].offerId);
  assert.equal(second.lifecycle, "EventRescheduled");
  assert.equal(after.items[0].event.offers[0].status, "UNKNOWN");
  assert.equal(before.items[0].event.id, extractEvents(fixturePage(concert(), url), trust, FIXTURE_NOW)[0].event.id);
  assert.ok(!extractEvents(fixturePage(concert(), url), trust, FIXTURE_NOW)[0].event.evidence.some(e =>
    ["event_lifecycle", "concert_occurrence_identifier"].includes(e.claim)));
});

test("no default occurrence approval, no cross-source or distinct-showing merge, no case folding provider IDs", async () => {
  const a = await collect(concert()), b = await collect(concert({ identifier: identifier("showing-001") }));
  const x = resolve(a.items[0])!, y = resolve(b.items[0])!;
  assert.ok(x && y); assert.notEqual(x.occurrenceKey, y.occurrenceKey);
  assert.equal(verifiedNoticeIdentity(sourceId, a.items[0], true, undefined, trust), null);
  assert.equal(resolve(a.items[0], false), null);
  assert.equal(resolve(a.items[0], true, { ...approval, propertyId: "series-id" }), null);
  assert.equal(resolve(a.items[0], true, { ...approval, sourceUrl: origin + "/different" }), null);
  const other = verifiedNoticeIdentity("different-source", a.items[0], true, { ...approval, sourceId: "different-source" }, trust);
  assert.ok(other); assert.notEqual(other.occurrenceKey, x.occurrenceKey);
  assert.equal(verifiedNoticeIdentity("different-source", a.items[0], true, approval, trust), null);
});

test("missing, unsafe, ambiguous identifiers are never guessed from title/date/slug", async () => {
  for (const id of [undefined, "Showing-001", { "@type": "PropertyValue", propertyID: approval.propertyId, value: "a; value=b" },
    [identifier(), identifier("other")], { "@type": "PropertyValue", propertyID: approval.propertyId, value: 123 }]) {
    const r = await collect(concert({ identifier: id }));
    assert.equal(r.items.length, 1);
    assert.ok(!r.items[0].event.evidence.some(e => e.claim === "concert_occurrence_identifier"));
    assert.equal(resolve(r.items[0]), null);
  }
});

test("collector provenance distinguishes one direct detail from inline listings and protects exact evidence", async () => {
  const r = await collect(concert(), { kind: "listing" });
  assert.equal(r.items[0].provenance?.direct, false);
  assert.ok(!r.items[0].event.evidence.some(e => ["concert_occurrence_identifier", "event_lifecycle"].includes(e.claim)));
  assert.equal(resolve(r.items[0]), null);
  const current = (await collect(concert())).items[0];
  assert.equal(current.provenance?.direct, true);
  const falsified = structuredClone(current);
  falsified.event.evidence.find(e => e.claim === "concert_occurrence_identifier")!.url = origin + "/other";
  assert.equal(resolve(falsified), null);
  const stale = structuredClone(current);
  stale.event.evidence.find(e => e.claim === "concert_occurrence_identifier")!.retrievedAt = "2026-12-28T01:50:00.000Z";
  assert.equal(resolve(stale), null);
  const duplicate = structuredClone(current);
  duplicate.event.evidence.push({ ...duplicate.event.evidence.find(e => e.claim === "concert_occurrence_identifier")!, id: "ev_conflict", excerpt: "identifier.propertyID=synthetic-showing-id; value=Other" });
  assert.equal(resolve(duplicate), null);
});

test("exact performer names and offer category evidence only; accents/homonyms and delimiters are not fuzzy aliases", async () => {
  assert.equal(concertArtistFollowKey("  HO\u0300A  "), "hòa");
  assert.notEqual(concertArtistFollowKey("Hòa"), concertArtistFollowKey("Hoa"));
  assert.equal(concertArtistFollowKey("Hòa; Hoa"), null);
  const r = await collect(concert({ performer: [
    { name: "Hòa" }, { name: "Hoa" }, { name: "HÒA" }, { name: "Hòa; Hoa" },
  ] }));
  const i = r.items[0], x = resolve(i)!;
  assert.deepEqual(i.artistNames, ["Hòa", "Hoa"]);
  assert.deepEqual(x.artistKeys, [{ key: "hòa", name: "Hòa" }, { key: "hoa", name: "Hoa" }]);
  assert.deepEqual(x.offers, [{ offerId: i.event.offers[0].id, category: "SYNTHETIC Vé A" }]);
  const changed = structuredClone(i);
  changed.artistNames = ["SYNTHETIC unrelated name"];
  changed.event.offers[0].category = "SYNTHETIC Vé B";
  assert.deepEqual(resolve(changed)?.artistKeys, []);
  assert.deepEqual(resolve(changed)?.offers, []);
});

test("postponement/cancellation proof independent of offers, ambiguous lifecycle/availability never certifies stock", async () => {
  for (const state of ["EventPostponed", "EventCancelled"] as const) {
    const r = await collect(concert({ eventStatus: state, offers: undefined }));
    assert.equal(r.complete, true);
    assert.equal(resolve(r.items[0])?.lifecycle, state);
    assert.ok(r.items[0].event.evidence.some(e => e.claim === "event_lifecycle" && e.excerpt === "eventStatus=" + state));
  }
  const bad = await collect(concert({ eventStatus: ["EventScheduled", "EventCancelled"], offers: offer({ availabilityStarts: "2026-12-27T12:00:00+07:00" }) }));
  assert.equal(bad.complete, false);
  assert.ok(bad.warnings.includes("CONFLICTING_EVENT_LIFECYCLE"));
  assert.equal(bad.items[0].event.offers[0].status, "UNKNOWN");
  assert.equal(bad.items[0].onSaleAt, null);
  assert.ok(!bad.items[0].event.evidence.some(e => e.claim === "event_lifecycle"));
  const ambiguous = await collect(concert({ offers: offer({ availability: ["InStock", "UnknownState"] }) }));
  assert.equal(ambiguous.complete, false);
  assert.equal(ambiguous.items[0].event.offers[0].status, "UNKNOWN");
  assert.ok(ambiguous.warnings.includes("INVALID_CONCERT_AVAILABILITY"));
  const cancelled = await collect(concert({ eventStatus: "EventCancelled", offers: offer({ availabilityStarts: "2026-12-29T12:00:00+07:00", availability: undefined }) }));
  assert.equal(cancelled.items[0].onSaleAt, null);
  assert.ok(!cancelled.items[0].event.evidence.some(e => e.claim === "ticket_sale_start"));
});

test("listing-to-detail provenance is direct only for the actual individual page, not registry kind or merged data", async () => {
  const listing = origin + "/concerts";
  const pages: Record<string, Page> = {
    [listing]: fixturePage({ "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: { "@type": "MusicEvent", url } }] }, listing),
    [url]: fixturePage(concert(), url),
  };
  const r = await collectConcertBatch({ id: sourceId, url: listing, kind: "listing" }, {
    now: FIXTURE_TIME, maxPages: 3, deadlineMs: 5000, trust,
    reader: async (requested, budget, binding) => { assert.equal(binding, requested); budget.useRead(); return pages[requested]; },
  });
  assert.equal(r.complete, true);
  assert.equal(r.items[0].provenance?.direct, true);
  assert.ok(resolve(r.items[0]));
});

test("exact category status and price observations retain canonical IDs through sale, sold-out and reopened changes", () => {
  const at = "2026-12-28T02:00:00.000Z";
  const records = [
    { availability: undefined, availabilityStarts: "2026-12-29T12:00:00+07:00", price: 100_000 },
    { availability: "InStock", availabilityStarts: "2026-12-27T12:00:00+07:00", price: 100_000 },
    { availability: "SoldOut", availabilityStarts: "2026-12-27T12:00:00+07:00", price: 150_000 },
    { availability: "InStock", availabilityStarts: "2026-12-27T12:00:00+07:00", price: 150_000 },
  ].map((fields) => extractEvents(fixturePage(concert({ offers: offer(fields) }), url, at), trust, Date.parse(at), true)[0].event);
  assert.equal(new Set(records.map(e => e.id)).size, 1);
  assert.equal(new Set(records.map(e => e.offers[0].id)).size, 1);
  assert.deepEqual(records.map(e => e.offers[0].status), ["UPCOMING_RELEASE", "AVAILABLE_VERIFIED", "SOLD_OUT", "AVAILABLE_VERIFIED"]);
  assert.deepEqual(records.map(e => e.offers[0].priceMin), [100_000, 100_000, 150_000, 150_000]);
  for (const event of records) {
    const ticket = event.offers[0];
    assert.ok(event.evidence.some(e => ticket.evidenceIds.includes(e.id) && e.claim === "ticket_offer" && e.excerpt?.startsWith("category=" + ticket.category + "; ")));
    assert.ok(event.evidence.some(e => ticket.evidenceIds.includes(e.id) && e.claim === "ticket_status" && e.url === url));
  }
  const noStock = extractEvents(fixturePage(concert({ offers: offer({ availability: undefined }) }), url), trust, FIXTURE_NOW, true)[0].event;
  assert.equal(noStock.offers[0].status, "UNKNOWN");
});
