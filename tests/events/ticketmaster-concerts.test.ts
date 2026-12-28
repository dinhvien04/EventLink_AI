import { test } from "node:test";
import assert from "node:assert/strict";
import { collectConcertBatch } from "../../src/server/concerts/collector.ts";
import { FIXTURE_TIME } from "./fixtures.ts";
import { RetrievalError } from "../../src/server/search/types.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import { sql } from "../../src/server/db/client.ts";
import { runConcertSync } from "../../src/server/db/concerts/sync.ts";
import {
  listConcerts,
  concertHistory,
} from "../../src/server/db/concerts/catalog.ts";

// Documentation-shaped synthetic records, never a response from Ticketmaster.
const SOURCE =
  "https://app.ticketmaster.com/discovery/v2/events.json?classificationName=music&countryCode=SG&size=12&sort=date%2Casc&source=ticketmaster";
const LINK = "https://seller.fixture.example.org/event/synthetic";
const IMAGE = "https://images.fixture.example.org/synthetic.jpg";
const KEY = "synthetic_test_key_12345";
const source = {
  id: "ticketmaster-fixture",
  url: SOURCE,
  kind: "listing" as const,
};
const env = {
  EVENTLINK_TICKETMASTER_CONCERTS_ENABLED: "1",
  TICKETMASTER_API_KEY: KEY,
  EVENTLINK_AUTHORIZED_SELLER_HOSTS:
    "app.ticketmaster.com,seller.fixture.example.org",
};
const event = {
  id: "SYNTHETIC1",
  type: "event",
  test: false,
  name: "Synthetic concert",
  url: LINK,
  classifications: [{ primary: true, segment: { name: "Music" } }],
  dates: {
    start: { dateTime: "2027-01-12T20:00:00+08:00", localDate: "2027-01-12" },
    timezone: "Asia/Singapore",
    status: { code: "offsale" },
  },
  sales: {
    public: {
      startDateTime: "2026-12-29T12:00:00+08:00",
      startTBD: false,
      endDateTime: "2027-01-12T10:00:00Z",
    },
  },
  _embedded: {
    venues: [
      {
        name: "Synthetic hall",
        city: { name: "Singapore" },
        country: { name: "Singapore", countryCode: "SG" },
      },
    ],
    attractions: [
      {
        name: "Synthetic artist",
        classifications: [{ segment: { name: "Music" } }],
      },
    ],
  },
  priceRanges: [{ type: "standard", currency: "SGD", min: 42, max: 65.5 }],
  images: [{ url: IMAGE, fallback: false }],
};
function payload(events: unknown[], totalPages = 1) {
  return {
    _embedded: { events },
    page: { number: 0, size: 12, totalElements: events.length, totalPages },
  };
}
async function collect(
  response: unknown,
  overrides: Record<string, string | undefined> = {},
) {
  const prior = Object.fromEntries(
    Object.keys({ ...env, ...overrides }).map((k) => [k, process.env[k]]),
  );
  for (const [k, v] of Object.entries({ ...env, ...overrides })) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  let reads = 0;
  try {
    const result = await collectConcertBatch(source, {
      now: FIXTURE_TIME,
      maxPages: 1,
      deadlineMs: 2000,
      reader: async (url, budget, required) => {
        assert.equal(url, SOURCE);
        assert.equal(required, SOURCE);
        reads++;
        budget.useRead();
        if (response instanceof RetrievalError) throw response;
        return {
          url,
          content: JSON.stringify(response),
          contentType: "application/json",
          retrievedAt: FIXTURE_TIME,
        };
      },
    });
    return { result, reads };
  } finally {
    for (const [k, v] of Object.entries(prior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("Ticketmaster listing is disabled without the separate opt-in and key", async () => {
  const disabled = await collect(payload([event]), {
    EVENTLINK_TICKETMASTER_CONCERTS_ENABLED: undefined,
  });
  assert.equal(disabled.reads, 0);
  assert.equal(disabled.result.complete, false);
  assert.deepEqual(disabled.result.items, []);
  assert.ok(disabled.result.warnings.includes("TICKETMASTER_DISABLED"));
  const noKey = await collect(payload([event]), {
    TICKETMASTER_API_KEY: undefined,
  });
  assert.equal(noKey.reads, 0);
  assert.ok(noKey.result.warnings.includes("TICKETMASTER_KEY_MISSING"));
});

test("documented Discovery response produces deduplicated, attributed public-sale evidence, not stock", async () => {
  const { result, reads } = await collect(payload([event, event]));
  assert.equal(reads, 1);
  assert.equal(result.cost.httpReads, 1);
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.event.startsAt, "2027-01-12T12:00:00.000Z");
  assert.equal(item.event.venue, "Synthetic hall");
  assert.deepEqual(item.artistNames, ["Synthetic artist"]);
  assert.equal(item.onSaleAt, "2026-12-29T04:00:00.000Z");
  assert.equal(item.event.officialUrl, LINK);
  assert.equal(item.event.offers[0].status, "UPCOMING_RELEASE");
  assert.equal(item.event.offers[0].priceMin, 42);
  assert.equal(item.event.offers[0].priceMax, 65.5);
  assert.ok(
    item.event.evidence.some(
      (e) =>
        e.url === SOURCE &&
        e.claim === "ticket_sale_start" &&
        e.excerpt === "Offer.availabilityStarts=2026-12-29T04:00:00.000Z",
    ),
  );
  assert.ok(
    item.event.evidence.some(
      (e) => e.url === LINK && e.claim === "official_source",
    ),
  );
  assert.ok(!JSON.stringify(result).includes(KEY));
  assert.ok(!JSON.stringify(result).includes(IMAGE));
});

test("a listing cannot certify stock; contradictory sale windows and duplicate IDs fail closed", async () => {
  const open = {
    ...event,
    dates: { ...event.dates, status: { code: "onsale" } },
    sales: {
      public: {
        startDateTime: "2026-12-27T00:00:00Z",
        endDateTime: "2027-01-12T10:00:00Z",
      },
    },
  };
  const good = await collect(payload([open]), {
    EVENTLINK_TICKETMASTER_APPROVED_IMAGE_URLS: IMAGE,
  });
  assert.equal(
    good.result.items[0].event.offers[0].status,
    "ON_SALE_UNVERIFIED",
  );
  assert.ok(
    good.result.items[0].event.evidence.some(
      (e) => e.claim === "event_image" && e.excerpt === "images.url=" + IMAGE,
    ),
  );
  const contradiction = {
    ...open,
    sales: {
      public: { ...open.sales.public, endDateTime: "2026-02-30T00:00:00Z" },
    },
  };
  const bad = await collect(payload([contradiction], 2));
  assert.equal(bad.result.items[0].onSaleAt, null);
  assert.equal(bad.result.items[0].event.offers[0].status, "UNKNOWN");
  assert.ok(
    !bad.result.items[0].event.evidence.some(
      (e) => e.claim === "ticket_sale_start",
    ),
  );
  assert.equal(bad.result.complete, false);
  assert.ok(bad.result.warnings.includes("TICKETMASTER_PAGINATION_LIMIT"));
  const duplicate = await collect(
    payload([
      event,
      {
        ...event,
        priceRanges: [{ type: "standard", currency: "SGD", min: 99, max: 100 }],
      },
    ]),
  );
  assert.deepEqual(duplicate.result.items, []);
  assert.ok(
    duplicate.result.warnings.includes("TICKETMASTER_DUPLICATE_CONFLICT"),
  );
});

test("refreshes preserve provider IDs but reject unreviewed links, non-music and credential echoes", async () => {
  const refreshed = await collect(
    payload([
      {
        ...event,
        priceRanges: [{ type: "standard", currency: "SGD", min: 90, max: 100 }],
      },
    ]),
  );
  const before = await collect(payload([event]));
  assert.equal(
    refreshed.result.items[0].event.id,
    before.result.items[0].event.id,
  );
  assert.equal(
    refreshed.result.items[0].event.offers[0].id,
    before.result.items[0].event.offers[0].id,
  );
  assert.equal(refreshed.result.items[0].event.offers[0].priceMin, 90);
  const other = await collect(
    payload([event, { ...event, id: "SYNTHETIC2", url: LINK + "2" }]),
  );
  assert.equal(other.result.items.length, 2);
  const unsafe = await collect(
    payload([
      { ...event, url: "https://other.example.org/event/1" },
      {
        ...event,
        id: "SPORT",
        classifications: [{ segment: { name: "Sports" } }],
      },
      { ...event, id: "SECRET", name: KEY },
    ]),
  );
  assert.deepEqual(unsafe.result.items, []);
  assert.ok(!JSON.stringify(unsafe.result).includes(KEY));
});

test("source errors and malformed envelopes return no fake records or retries", async () => {
  const limited = await collect(new RetrievalError("RATE_LIMIT"));
  assert.equal(limited.reads, 1);
  assert.equal(limited.result.cost.httpReads, 1);
  assert.equal(limited.result.complete, false);
  assert.deepEqual(limited.result.items, []);
  assert.ok(limited.result.warnings.includes("SOURCE_RATE_LIMIT"));
  const malformed = await collect({
    error: { message: "synthetic upstream failure" },
  });
  assert.deepEqual(malformed.result.items, []);
  assert.ok(
    malformed.result.warnings.includes("TICKETMASTER_INVALID_RESPONSE"),
  );
});

test("Discovery observations survive the existing leased sync, catalog and history contracts", async () => {
  const prior = Object.fromEntries(
    Object.keys(env).map((k) => [k, process.env[k]]),
  );
  Object.assign(process.env, env);
  const db = new SqliteWorkspace();
  try {
    await db.query(
      sql(
        "INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",
        source.id,
        SOURCE,
        "listing",
        FIXTURE_TIME,
      ),
    );
    const sync = await runConcertSync(
      db,
      (s, o) =>
        collectConcertBatch(s, {
          ...o,
          reader: async (url, budget) => {
            assert.equal(url, SOURCE);
            budget.useRead();
            return {
              url,
              content: JSON.stringify(payload([event])),
              contentType: "application/json",
              retrievedAt: FIXTURE_TIME,
            };
          },
        }),
      { now: () => FIXTURE_TIME },
    );
    assert.equal(sync.saved, 1);
    assert.equal(sync.status, "success");
    const catalog = await listConcerts(
      db,
      new Request("https://fixture.example.org/api/concerts"),
      FIXTURE_TIME,
    );
    const item = catalog.items[0];
    assert.equal(catalog.items.length, 1);
    assert.deepEqual(item.artistNames, ["Synthetic artist"]);
    assert.equal(item.onSaleAt, "2026-12-29T04:00:00.000Z");
    assert.equal(item.event.officialUrl, LINK);
    const offer = item.event.offers[0];
    assert.equal(offer.status, "UPCOMING_RELEASE");
    assert.equal(offer.priceMax, 65.5);
    const history = await concertHistory(
      db,
      new Request("https://fixture.example.org/history?offerId=" + offer.id),
      item.event.id,
      FIXTURE_TIME,
    );
    assert.equal(history.observations.length, 1);
    assert.equal(history.observations[0].status, "UPCOMING_RELEASE");
    assert.equal(history.observations[0].currency, "SGD");
    assert.ok(history.observations[0].evidence.some((e) => e.url === SOURCE));
  } finally {
    db.close();
    for (const [k, v] of Object.entries(prior)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
