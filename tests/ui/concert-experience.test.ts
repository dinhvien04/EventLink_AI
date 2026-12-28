import { test } from "node:test";
import assert from "node:assert/strict";
import type { ConcertItem } from "../../src/lib/concerts.ts";
import {
  calendarTime,
  concertCalendar,
} from "../../src/lib/concert-calendar.ts";
import type { Evidence } from "../../src/contracts/eventlink.ts";

const ts = "2026-12-28T04:00:00Z";
const evidence: Evidence = {
  id: "fixture",
  url: "https://example.test/ticket",
  title: "TEST FIXTURE",
  sourceType: "authorized_seller",
  retrievedAt: ts,
  claim: "ticket_sale_start",
  excerpt: "Offer.availabilityStarts=2027-01-01T02:00:00.000Z",
  limitations: null,
};
const item: ConcertItem = {
  event: {
    id: "fixture",
    title: "TEST FIXTURE, 🎶;\\\nBEGIN:VEVENT " + "Tiếng Việt ".repeat(12),
    category: "concert",
    organizer: null,
    startsAt: "2027-01-03T20:00:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venue: "Hall; room",
    city: "Hà Nội",
    country: "VN",
    officialUrl: evidence.url,
    accessibility: { status: "unknown", details: null, evidenceIds: [] },
    offers: [],
    evidence: [evidence],
  },
  onSaleAt: "2027-01-01T02:00:00Z",
  lastSyncedAt: ts,
};
const stamp = new Date(ts);
const unfolded = (ics: string) => ics.replace(/\r\n /g, "");
test("calendar exports real UTC time, stable distinct UIDs, escaped folded Vietnamese text and no invented end", () => {
  const p = concertCalendar(item, "performance", "vi", stamp)!;
  const s = concertCalendar(item, "sale", "en", stamp)!;
  assert.ok(p && s);
  assert.match(p.text, /DTSTART:20270103T200000Z\r\n/);
  assert.match(s.text, /DTSTART:20270101T020000Z\r\n/);
  assert.match(unfolded(s.text), /not confirm ticket availability/);
  assert.equal(p.text.includes("DTEND:"), false);
  assert.equal(s.text.includes("DTEND:"), false);
  assert.match(unfolded(p.text), /TEST FIXTURE\\, 🎶\\;\\\\\\nBEGIN:VEVENT/);
  assert.equal(p.text.match(/\r\nBEGIN:VEVENT\r\n/g)?.length, 1);
  assert.match(p.text, /URL:https:\/\/example.test\/ticket/);
  assert.ok(
    p.text.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
  );
  const uid = (text: string) => unfolded(text).match(/UID:[^\r\n]+/)?.[0];
  assert.notEqual(uid(p.text), uid(s.text));
  assert.equal(
    uid(p.text),
    uid(
      concertCalendar(
        item,
        "performance",
        "en",
        new Date("2026-12-29T00:00:00Z"),
      )!.text,
    ),
  );
  assert.match(
    concertCalendar(
      { ...item, event: { ...item.event, endsAt: "2027-01-03T22:00:00Z" } },
      "performance",
      "en",
      stamp,
    )!.text,
    /DTEND:20270103T220000Z/,
  );
});
test("calendar excludes unknown/impossible time and unevidenced sale, rejects unsafe URL", () => {
  assert.equal(
    concertCalendar(
      { ...item, event: { ...item.event, startsAt: null } },
      "performance",
      "vi",
      stamp,
    ),
    null,
  );
  assert.equal(
    concertCalendar(
      { ...item, event: { ...item.event, startsAt: "2027-02-30T18:00:00Z" } },
      "performance",
      "vi",
      stamp,
    ),
    null,
  );
  assert.equal(
    concertCalendar({ ...item, onSaleAt: null }, "sale", "en", stamp),
    null,
  );
  assert.equal(
    concertCalendar(
      {
        ...item,
        event: {
          ...item.event,
          evidence: [{ ...evidence, claim: "ticket_status" }],
        },
      },
      "sale",
      "vi",
      stamp,
    ),
    null,
  );
  const unsafe = {
    ...item,
    event: {
      ...item.event,
      officialUrl: "javascript:alert(1)",
      evidence: [{ ...evidence, url: "javascript:alert(1)" }],
    },
  };
  assert.equal(concertCalendar(unsafe, "sale", "en", stamp), null);
  assert.doesNotMatch(
    concertCalendar(unsafe, "performance", "en", stamp)!.text,
    /URL:/,
  );
  const wrong = {
    ...item,
    event: { ...item.event, endsAt: "2027-01-01T00:00:00Z" },
  };
  assert.doesNotMatch(
    concertCalendar(wrong, "performance", "en", stamp)!.text,
    /DTEND:/,
  );
});

test("R3-A1 sale schedule rejects missing, mismatched, conflicting or future authoritative evidence", () => {
  const valid = {
    ...evidence,
    excerpt: "Offer.availabilityStarts=2026-12-29T05:00:00.000Z",
  };
  const candidate = { ...item, onSaleAt: "2027-02-01T00:00:00.000Z" };
  const matching = {
    ...valid,
    excerpt: "Offer.availabilityStarts=2027-02-01T00:00:00.000Z",
  };
  const reject: [string, Evidence[]][] = [
    ["lead reproducer: mismatch", [valid]],
    ["missing excerpt", [{ ...matching, excerpt: null }]],
    ["wrong format", [{ ...matching, excerpt: "2027-02-01T00:00:00.000Z" }]],
    [
      "embedded timestamp",
      [{ ...matching, excerpt: "unstructured " + matching.excerpt }],
    ],
    [
      "multiple dates in one excerpt",
      [{ ...matching, excerpt: matching.excerpt + "; " + valid.excerpt }],
    ],
    [
      "conflicting authoritative sources",
      [
        matching,
        { ...valid, id: "conflict", url: "https://example.test/other" },
      ],
    ],
    [
      "future source",
      [{ ...matching, retrievedAt: "2026-12-28T04:00:00.001Z" }],
    ],
    [
      "matching plus future source",
      [
        matching,
        { ...matching, id: "future", retrievedAt: "2026-12-29T04:00:00Z" },
      ],
    ],
    [
      "invalid source time",
      [{ ...matching, retrievedAt: "2026-02-30T04:00:00Z" }],
    ],
    ["untrusted source", [{ ...matching, sourceType: "secondary" }]],
    ["invalid URL", [{ ...matching, url: "javascript:alert(1)" }]],
    [
      "missing proof alongside valid claim",
      [matching, { ...matching, id: "missing", excerpt: null }],
    ],
    ["no sale evidence", [{ ...matching, claim: "ticket_status" }]],
    [
      "different millisecond",
      [
        {
          ...matching,
          excerpt: "Offer.availabilityStarts=2027-02-01T00:00:00.001Z",
        },
      ],
    ],
  ];
  for (const [label, evidence] of reject) {
    const input = { ...candidate, event: { ...candidate.event, evidence } };
    assert.equal(
      calendarTime(input, "sale", stamp.getTime()),
      null,
      label + " (display)",
    );
    assert.equal(
      concertCalendar(input, "sale", "en", stamp),
      null,
      label + " (ICS)",
    );
  }
  // A valid performance remains exportable even if sale provenance conflicts.
  assert.ok(
    concertCalendar(
      { ...candidate, event: { ...candidate.event, evidence: [valid] } },
      "performance",
      "en",
      stamp,
    ),
  );
});

test("R3-A1 sale uses canonical instant equality and the exact corroborating source URL", () => {
  const saleSource = {
    ...evidence,
    url: "https://example.test/verified-sale",
    excerpt: "Offer.availabilityStarts=2027-01-01T02:00:00.120Z",
  };
  const agreed = {
    ...item,
    onSaleAt: "2027-01-01T02:00:00.12+00:00",
    event: {
      ...item.event,
      evidence: [
        {
          ...evidence,
          claim: "ticket_status",
          url: "https://example.test/other",
        },
        saleSource,
        {
          ...saleSource,
          id: "corroborating",
          url: "https://example.test/corroborates",
        },
      ],
    },
  };
  assert.ok(calendarTime(agreed, "sale", stamp.getTime()));
  const ics = concertCalendar(agreed, "sale", "en", stamp)!;
  assert.ok(ics);
  assert.match(ics.text, /DTSTART:20270101T020000Z/);
  assert.match(ics.text, /URL:https:\/\/example.test\/verified-sale\r\n/);
  assert.doesNotMatch(
    ics.text,
    /URL:https:\/\/example.test\/(other|ticket|corroborates)/,
  );
  assert.equal(
    calendarTime(
      { ...agreed, onSaleAt: "2027-01-01T02:00:00.1201Z" },
      "sale",
      stamp.getTime(),
    ),
    null,
  );
  assert.equal(
    concertCalendar(
      { ...agreed, onSaleAt: "2027-01-01T02:00:00.1201Z" },
      "sale",
      "en",
      stamp,
    ),
    null,
  );
});

import { summarizeConcertHistory } from "../../src/lib/concert-trend.ts";
import type { PriceObservation } from "../../src/lib/concerts.ts";
const price = (
  at: string,
  min: number | null,
  max: number | null,
  currency: string | null = "VND",
  verified = true,
): PriceObservation => ({
  observedAt: at,
  priceMin: min,
  priceMax: max,
  currency,
  status: "UNKNOWN",
  evidence: verified
    ? [{ ...evidence, claim: "ticket_offer", retrievedAt: at }]
    : [],
});
const a = "2026-12-25T04:00:00Z",
  b = "2026-12-26T04:00:00Z",
  c = "2026-12-27T04:00:00Z";
test("price trend uses latest adjacent exact verified points, distinguishes zero and currency", () => {
  const result = summarizeConcertHistory([
    price(a, 0, 0),
    price(b, 50000, 50000),
  ]);
  assert.deepEqual(result, [
    {
      currency: "VND",
      latest: { at: b, amount: 50000 },
      previous: { at: a, amount: 0 },
    },
  ]);
  assert.deepEqual(
    summarizeConcertHistory([
      price(a, 10, 10, "USD"),
      price(b, 10000, 10000),
      price(c, 20000, 20000),
    ]),
    [
      { currency: "USD", latest: { at: a, amount: 10 }, previous: null },
      {
        currency: "VND",
        latest: { at: c, amount: 20000 },
        previous: { at: b, amount: 10000 },
      },
    ],
  );
});
test("unknown, ranges, unverified gaps, same instant and currency switches break the trend", () => {
  const first = price(a, 10000, 10000),
    latest = price(c, 20000, 20000);
  for (const middle of [
    price(b, null, null, null),
    price(b, 10000, 15000),
    price(b, 15000, 15000, "USD"),
    price(b, 15000, 15000, "VND", false),
  ]) {
    const vnd = summarizeConcertHistory([first, middle, latest]).find(
      (x) => x.currency === "VND",
    );
    assert.deepEqual(vnd, {
      currency: "VND",
      latest: { at: c, amount: 20000 },
      previous: null,
    });
  }
  assert.equal(
    summarizeConcertHistory([first, price(b, 15000, null)])[0].latest,
    null,
  );
  assert.equal(
    summarizeConcertHistory([first, price(a, 50000, 50000)])[0].previous,
    null,
  );
  assert.deepEqual(summarizeConcertHistory([price(a, null, null, null)]), []);
});

import {
  isWatchChangeFor,
  watchChangeBody,
} from "../../src/lib/watch-change.ts";
import type { WatchRecord } from "../../src/contracts/eventlink.ts";
const watch: WatchRecord = {
  id: "fixture-watch",
  eventId: item.event.id,
  eventTitle: item.event.title,
  enabled: true,
  lastCheckedAt: null,
  nextCheckAt: null,
  status: "UNKNOWN",
  changes: [],
  evidence: [],
};
test("watch update requires matching id, event and requested state in complete server response", () => {
  assert.deepEqual(watchChangeBody(watch.id, false), {
    id: watch.id,
    enabled: false,
    consent: true,
  });
  const valid = { watch: { ...watch, enabled: false } };
  const validate = isWatchChangeFor(watch, false);
  assert.ok(validate(valid));
  assert.equal(validate({ watch }), false);
  assert.equal(validate({ watch: { ...valid.watch, id: "other" } }), false);
  assert.equal(
    validate({ watch: { ...valid.watch, eventId: "other" } }),
    false,
  );
  assert.equal(validate({ watch: { id: watch.id, enabled: false } }), false);
  assert.ok(isWatchChangeFor(valid.watch, true)({ watch }));
});
