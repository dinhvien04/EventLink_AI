import { test } from "node:test";
import assert from "node:assert/strict";
import { collectConcertBatch, concertBatchBudget, type ConcertCollectionOptions } from "../../src/server/concerts/collector.ts";
import { configuredTrust, extractEvents } from "../../src/server/events/extraction.ts";
import { RetrievalError } from "../../src/server/search/types.ts";
import type { Page, PageReader } from "../../src/server/search/reader.ts";
import { FIXTURE_TIME, FIXTURE_NOW, fixtureEvent, fixturePage } from "./fixtures.ts";

// Contract fixtures only: Schema.org EventSeries/subEvent/MusicEvent, no provider payloads.
const host = "https://series.fixture.example.org";
const feed = host + "/season.json";
const a = host + "/events/alpha";
const b = host + "/events/beta";
const trust = configuredTrust({ EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: "series.fixture.example.org" });
const source = { id: "fixture-series", url: feed, kind: "listing" as const };
const concert = (overrides: Record<string, unknown> = {}) => fixtureEvent({
  "@type": "MusicEvent", name: "SYNTHETIC Season Concert",
  performer: [{ "@type": "Person", name: "Synthetic Artist" }],
  offers: { "@type": "Offer", name: "Synthetic A", sku: "a", price: 100_000, priceCurrency: "VND", availability: "InStock" },
  ...overrides,
});
const series = (children: unknown[]) => ({
  "@context": "https://schema.org", "@type": "EventSeries", name: "SYNTHETIC Parent",
  performer: { "@type": "Person", name: "Parent Artist" },
  offers: { "@type": "Offer", name: "Parent ticket", price: 999, priceCurrency: "VND" },
  subEvent: children,
});
const jsonPage = (url: string, value: unknown): Page => ({
  url, contentType: "application/ld+json", retrievedAt: FIXTURE_TIME,
  content: JSON.stringify(value),
});
function fixture(pages: Record<string, Page | Error>, overrides: Partial<ConcertCollectionOptions> = {}) {
  const calls: string[] = [];
  const reader: PageReader = async (url, budget, binding) => {
    assert.equal(binding, url);
    calls.push(url);
    budget.useRead();
    const page = pages[url];
    if (!page) throw new Error("unplanned fixture read");
    if (page instanceof Error) throw page;
    return page;
  };
  return { calls, options: { now: FIXTURE_TIME, maxPages: 4, deadlineMs: 5_000, reader, trust, ...overrides } };
}
test("documented EventSeries children are distinct observations; parent fields are never inherited", async () => {
  const p = jsonPage(feed, series([
    concert({ name: "SYNTHETIC Inline", performer: undefined, offers: undefined }),
    { "@type": "MusicEvent", url: a },
    concert({ name: "SYNTHETIC Later", startDate: "2027-01-11T10:00:00+07:00", endDate: undefined,
      performer: [{ "@type": "Person", name: "Hòa" }, { "@type": "Person", name: "Hoa" }, { "@type": "Place", name: "Not a performer" }],
      offers: { "@type": "Offer", name: "Synthetic B", availability: "SoldOut" },
    }),
  ]));
  const f = fixture({ [feed]: p, [a]: fixturePage(concert(), a) });
  const result = await collectConcertBatch(source, f.options);
  assert.deepEqual(f.calls, [feed, a]);
  assert.equal(result.items.length, 3);
  assert.equal(result.complete, true);
  assert.equal(result.cost.httpReads, 2);
  const inline = result.items.find(i => i.event.title === "SYNTHETIC Inline")!;
  assert.deepEqual(inline.artistNames, []);
  assert.deepEqual(inline.event.offers, []);
  const later = result.items.find(i => i.event.title === "SYNTHETIC Later")!;
  assert.deepEqual(later.artistNames, ["Hòa", "Hoa"]);
  assert.equal(later.event.offers[0].priceMin, null);
  assert.equal(later.event.offers[0].status, "UNKNOWN");
  assert.ok(later.event.evidence.some(e => e.url === feed && e.claim === "ticket_status" && e.retrievedAt === FIXTURE_TIME));
  assert.equal(result.items.find(i => i.event.officialUrl === a)!.event.offers[0].status, "AVAILABLE_VERIFIED");
  assert.equal(new Set(result.items.map(i => i.event.id)).size, 3);
  assert.deepEqual(extractEvents(p, trust, FIXTURE_NOW), [], "ordinary search does not expand series");
});
test("malformed or missing date, invalid offset and wrong end chronology are explicit partials", async () => {
  const f = fixture({ [feed]: jsonPage(feed, series([
    concert({ name: "SYNTHETIC missing", startDate: undefined }),
    concert({ name: "SYNTHETIC invalid", startDate: "2027-01-10T25:00:00+07:00" }),
    concert({ name: "SYNTHETIC invalid offset", startDate: "2027-01-10T10:00:00+19:30" }),
    concert({ name: "SYNTHETIC backwards end", endDate: "2027-01-09T10:00:00+07:00" }),
    concert({ name: "SYNTHETIC date only", startDate: "2027-01-11", endDate: undefined }),
  ])) });
  const r = await collectConcertBatch(source, f.options);
  assert.equal(r.complete, false);
  assert.equal(r.items.length, 2);
  assert.ok(r.warnings.includes("CONCERT_DATE_INVALID"));
  assert.ok(r.warnings.includes("CONFLICTING_EVENT_TIME"));
  const valid = r.items.find(i => i.event.title === "SYNTHETIC backwards end")!;
  assert.equal(valid.event.endsAt, null);
  assert.equal(r.items.find(i => i.event.title === "SYNTHETIC date only")!.event.startsAt, null);
});
test("nested series explicit links are bounded and no remote graph reference or wrong redirect is read", async () => {
  const f = fixture({ [feed]: jsonPage(feed, series([
    { "@type": "MusicEvent", url: a },
    { "@type": "MusicEvent", url: b },
    { "@type": "MusicEvent", url: "https://other.fixture.example.org/event" },
    { "@type": "MusicEvent", url: "https://127.0.0.1/event" },
    { "@id": "https://series.fixture.example.org/hidden" },
    { "@type": "MusicEvent", url: host + "/account" },
  ])), [a]: fixturePage(concert(), a), [b]: fixturePage(concert(), host + "/events/redirected") });
  const result = await collectConcertBatch(source, f.options);
  assert.deepEqual(f.calls, [feed, a, b]);
  assert.equal(result.items.length, 1);
  assert.equal(result.complete, false);
  assert.ok(result.warnings.includes("DETAIL_UNREVIEWED_URL"));
  assert.ok(result.warnings.includes("DETAIL_BLOCKED_SOURCE"));
  assert.ok(result.warnings.includes("SERIES_UNSUPPORTED_CHILD"));
  assert.equal(result.cost.maxHttpReads, concertBatchBudget(f.options).maxHttpReads);
});
test("JSON-LD malformed payloads never become successful or inherit a parent's event", async () => {
  const page: Page = { ...jsonPage(feed, {}), content: '{"@type":"EventSeries","subEvent":[' };
  const f = fixture({ [feed]: page });
  const r = await collectConcertBatch(source, f.options);
  assert.equal(r.complete, false);
  assert.deepEqual(r.items, []);
  assert.ok(r.warnings.includes("MALFORMED_STRUCTURED_DATA"));
});
test("same category with distinct offer identity is ambiguous; conflicting duplicate offers have no asserted booking/check", async () => {
  const makeOffer = (sku: string, price: number) => ({ "@type": "Offer", name: "Synthetic A", sku, price, priceCurrency: "VND", availability: "InStock", url: a });
  const one = concert({ offers: [makeOffer("a", 100), makeOffer("a", 200)] });
  const f = fixture({ [a]: fixturePage(one, a) });
  const conflicted = await collectConcertBatch({ ...source, url: a, kind: "event" }, f.options);
  const offer = conflicted.items[0].event.offers[0];
  assert.equal(conflicted.complete, false);
  assert.equal(offer.status, "UNKNOWN");
  assert.equal(offer.priceMin, null);
  assert.equal(offer.bookingUrl, null);
  assert.equal(offer.checkedAt, null);
  const f2 = fixture({ [feed]: jsonPage(feed, series([{ "@type": "MusicEvent", url: a }, { "@type": "MusicEvent", url: b }])),
    [a]: fixturePage(concert({ offers: makeOffer("a", 100) }), a),
    [b]: fixturePage(concert({ offers: makeOffer("b", 100) }), b) });
  const result = await collectConcertBatch(source, f2.options);
  assert.equal(result.items.length, 1);
  assert.equal(result.complete, false);
  assert.equal(result.items[0].event.offers[0].status, "UNKNOWN");
  assert.ok(result.warnings.includes("DUPLICATE_OFFER_CONFLICT"));
});
test("series budget and denied detail preserve prior result and mark traversal incomplete", async () => {
  const f = fixture({ [feed]: jsonPage(feed, series([
    concert({ name: "SYNTHETIC inline" }), { "@type": "MusicEvent", url: a }, { "@type": "MusicEvent", url: b },
  ])), [a]: new RetrievalError("BLOCKED_SOURCE"), [b]: fixturePage(concert(), b) }, { maxPages: 2 });
  const r = await collectConcertBatch(source, f.options);
  assert.equal(r.complete, false);
  assert.equal(r.items.length, 1);
  assert.deepEqual(f.calls, [feed, a]);
  assert.ok(r.warnings.includes("DETAIL_BLOCKED_SOURCE"));
  assert.ok(r.warnings.includes("BATCH_PAGE_OR_READ_LIMIT"));
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
});

test("a series mistakenly configured as a direct event cannot assert category inventory or inherit page-wide labels", async () => {
  const p = fixturePage(series([concert({ name: "SYNTHETIC explicit category" })]), a);
  const f = fixture({ [a]: p });
  const r = await collectConcertBatch({ ...source, url: a, kind: "event" }, f.options);
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("SOURCE_LIST_CONTAINER_NOT_DIRECT"));
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
  const noOffer = fixturePage(series([concert({ name: "SYNTHETIC no offer", offers: undefined })]), a);
  noOffer.content += "<p>Ticket price: free. Ticket status: sold out. Wheelchair accessibility: yes.</p>";
  const f2 = fixture({ [a]: noOffer });
  const r2 = await collectConcertBatch({ ...source, url: a, kind: "event" }, f2.options);
  assert.deepEqual(r2.items[0].event.offers, []);
  assert.equal(r2.items[0].event.accessibility.status, "unknown");
});

test("malformed declared URL and schedule-only series never become inline observations", async () => {
  const invalid = concert({ url: { "@id": a } });
  const f = fixture({ [feed]: jsonPage(feed, series([invalid])) });
  const r = await collectConcertBatch(source, f.options);
  assert.equal(r.complete, false);
  assert.deepEqual(r.items, []);
  assert.ok(r.warnings.includes("CONCERT_EVENT_URL_INVALID"));
  const p = fixturePage(series([]), feed);
  p.content += "<h1>Concert series</h1><p>Event date: 2027-01-10</p>";
  const r2 = await collectConcertBatch(source, fixture({ [feed]: p }).options);
  assert.deepEqual(r2.items, []);
  assert.ok(r2.warnings.includes("SERIES_UNSUPPORTED_CHILD"));
});

test("contradictory sales windows never establish release time or stock", async () => {
  const f = fixture({ [a]: fixturePage(concert({ offers: {
    "@type": "Offer", name: "Synthetic A", availability: "InStock",
    availabilityStarts: "2027-01-09T09:00:00+07:00", availabilityEnds: "2027-01-08T09:00:00+07:00",
  } }), a) });
  const r = await collectConcertBatch({ ...source, url: a, kind: "event" }, f.options);
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("CONFLICTING_OFFER_STATUS"));
  assert.equal(r.items[0].onSaleAt, null);
  assert.equal(r.items[0].event.offers[0].status, "UNKNOWN");
});

test("multiple embedded graph documents respect the 12-event page and reserved item caps", async () => {
  const items = (start: number) => Array.from({ length: 8 }, (_, i) =>
    concert({ name: "SYNTHETIC distinct " + (start + i) }));
  const p = fixturePage(items(0), feed);
  p.content += '<script type="application/ld+json">' + JSON.stringify(items(8)) + '</script>';
  const f = fixture({ [feed]: p }, { maxPages: 1 });
  const r = await collectConcertBatch(source, f.options);
  assert.equal(r.items.length, 12);
  assert.equal(r.complete, false);
  assert.ok(r.warnings.includes("STRUCTURED_TRAVERSAL_LIMIT"));
  assert.ok(r.items.length <= concertBatchBudget(f.options).maxItems);
});

test('different explicit showing IDs with identical catalog title/time/venue are not merged or persisted as one', async()=>{
 const id=(value:string)=>({'@type':'PropertyValue',propertyID:'synthetic-showing-id',value});
 const f=fixture({[feed]:jsonPage(feed,series([{ '@type':'MusicEvent',url:a },{ '@type':'MusicEvent',url:b }])),
  [a]:fixturePage(concert({identifier:id('show-001')}),a),
  [b]:fixturePage(concert({identifier:id('show-002')}),b)});
 const result=await collectConcertBatch(source,f.options);
 assert.equal(result.complete,false);
 assert.deepEqual(result.items,[]);
 assert.ok(result.warnings.includes('CONFLICTING_CONCERT_OCCURRENCE_ID'));
 // Even a container without direct identity evidence must not conflate siblings.
 const inline=fixture({[feed]:jsonPage(feed,series([concert({identifier:id('show-001')}),concert({identifier:id('show-002')})]))});
 const inResult=await collectConcertBatch(source,inline.options);
 assert.equal(inResult.complete,false);
 assert.deepEqual(inResult.items,[]);
 assert.ok(inResult.warnings.includes('CONFLICTING_CONCERT_OCCURRENCE_ID'));
});

test('recurring collection permission limits exact same-origin reads before the reader is called',async()=>{
 const f=fixture({[feed]:jsonPage(feed,series([{ '@type':'MusicEvent',url:a },{ '@type':'MusicEvent',url:b }])),
  [a]:fixturePage(concert(),a),[b]:fixturePage(concert({name:'SYNTHETIC unapproved'}),b)}, {allowedUrls:[feed,a]});
 const r=await collectConcertBatch(source,f.options);
 assert.deepEqual(f.calls,[feed,a]);
 assert.equal(r.items.length,1);assert.equal(r.complete,false);
 assert.ok(r.warnings.includes('DETAIL_COLLECTION_PERMISSION_MISSING'));
 const denied=fixture({[feed]:jsonPage(feed,series([]))},{allowedUrls:[a]});
 const blocked=await collectConcertBatch(source,denied.options);
 assert.deepEqual(denied.calls,[]);assert.equal(blocked.cost.httpReads,0);
 assert.ok(blocked.warnings.includes('SOURCE_COLLECTION_PERMISSION_MISSING'));
});
