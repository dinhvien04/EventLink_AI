import { test } from "node:test";
import assert from "node:assert/strict";
import type { Event } from "../../src/contracts/eventlink.ts";
import { createEventControllers } from "../../src/server/events/controller.ts";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { configuredLimits, LimitGate } from "../../src/server/search/limits.ts";
import {
  configureWorkspaceDb,
  type WorkspaceDb,
  WorkspaceError,
  one,
} from "../../src/server/db/client.ts";
import {
  getCatalogEvent,
  persistCatalogEvent,
} from "../../src/server/db/catalog.ts";
import { reserveQuota } from "../../src/server/db/session.ts";
import { queryCatalog } from "../../src/server/db/catalog-search.ts";
import { GET } from "../../src/app/api/events/[id]/route.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import {
  fixtureEvent,
  fixturePage,
  FIXTURE_TIME,
  official,
  seller,
} from "./fixtures.ts";

/** SYNTHETIC fixtures, real C SQLite migration and gateway, no network or secrets. */
const validId = "event_" + "a".repeat(24);
const missingOffer = "offer_" + "b".repeat(24);
const request = (path: "search" | "verify", body: unknown) =>
  new Request(`https://fixture.example.org/api/events/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const counters = () => ({ searches: 0, reads: 0 });
function createFixtureService(
  clock: () => string,
  count: ReturnType<typeof counters>,
  env: Record<string, string> = {},
) {
  return new EventService({
    now: () => Date.parse(clock()),
    trust: configuredTrust({
      EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: "organizer.fixture.example.org",
      EVENTLINK_AUTHORIZED_SELLER_HOSTS: "seller.fixture.example.org",
    }),
    gate: new LimitGate(configuredLimits(env), () => Date.parse(clock())),
    providers: [
      {
        name: "serper",
        async search() {
          count.searches++;
          return [
            {
              url: official,
              title: "SYNTHETIC FIXTURE",
              snippet: "Synthetic fixture only",
              provider: "serper",
              retrievedAt: clock(),
            },
          ];
        },
      },
    ],
    reader: async (url, budget) => {
      budget.useRead();
      count.reads++;
      const data = fixtureEvent({
        offers: {
          "@type": "Offer",
          name: "General registration",
          price: 0,
          priceCurrency: "VND",
          availability: "SoldOut",
        },
        accessibilitySummary:
          "Synthetic fixture wheelchair access details, not a real venue.",
      });
      return fixturePage(data, url, clock());
    },
  });
}
function controller(
  db: WorkspaceDb,
  count: ReturnType<typeof counters>,
  clock = () => FIXTURE_TIME,
  env: Record<string, string> = {},
) {
  return createEventControllers({
    db: () => db,
    service: createFixtureService(clock, count, env),
    clock,
  });
}
async function error(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, code);
  assert.equal(response.headers.get("cache-control"), "no-store");
}
async function search(
  api: ReturnType<typeof controller>,
): Promise<{
  events: Event[];
  persistedEventIds: string[];
  warnings: string[];
}> {
  const response = await api.search(
    request("search", { locale: "vi", city: "Hà Nội" }),
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.ok, true);
  return result.data;
}

// Independent service instances share actual database quota/canonical IDs, not any cache.
test("POST search persists canonical IDs; independent HTTP controllers enforce the shared provider quota", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  const env = {
    EVENTLINK_PROVIDER_CALLS_PER_DAY: "6",
    EVENTLINK_PROVIDER_CALLS_PER_MONTH: "6",
  };
  const first = await search(controller(db, count, undefined, env));
  assert.equal(first.events.length, 1);
  const id = first.events[0].id;
  assert.deepEqual(first.persistedEventIds, [id]);
  assert.ok(await getCatalogEvent(db, id, FIXTURE_TIME));
  const second = await search(controller(db, count, undefined, env));
  assert.deepEqual(second.persistedEventIds, [id]);
  assert.equal(count.searches, 2);
  const blocked = await controller(db, count, undefined, env).search(
    request("search", { locale: "vi" }),
  );
  await error(blocked, 429, "QUOTA_EXCEEDED");
  assert.equal(blocked.headers.get("retry-after"), "3600");
  assert.equal(count.searches, 2);
  assert.equal(count.reads, 2);
  assert.equal(
    (
      await one<{ used: number }>(
        db,
        "SELECT used FROM workspace_quota WHERE bucket=?",
        "retrieval:provider-day",
      )
    )?.used,
    6,
  );
});

test("cold-start GET and POST verify use persisted identity; reject substituted URL and offer; no read on GET", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  const discovered = (await search(controller(db, count))).events[0];
  const cold = controller(db, count);
  const before = { ...count };
  const response = await cold.detail(discovered.id);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { data, ok } = await response.json();
  assert.equal(ok, true);
  assert.deepEqual(Object.keys(data), ["event"]);
  assert.equal(data.event.id, discovered.id);
  assert.equal(data.event.officialUrl, official);
  assert.equal(data.event.offers[0].status, "SOLD_OUT");
  assert.equal(data.event.offers[0].priceMin, 0);
  assert.equal(data.event.accessibility.status, "verified");
  assert.equal("priceSourceAvailable" in data.event.offers[0], false);
  assert.equal("lastObservedStatus" in data.event.offers[0], false);
  assert.deepEqual(count, before);
  await error(
    await cold.verify(
      request("verify", { eventId: discovered.id, officialUrl: seller }),
    ),
    400,
    "BAD_REQUEST",
  );
  await error(
    await cold.verify(
      request("verify", { eventId: discovered.id, offerId: missingOffer }),
    ),
    404,
    "NOT_FOUND",
  );
  assert.deepEqual(count, before);
  const verified = await cold.verify(
    request("verify", {
      eventId: discovered.id,
      offerId: discovered.offers[0].id,
    }),
  );
  assert.equal(verified.status, 200);
  const payload = await verified.json();
  assert.equal(payload.data.status, "SOLD_OUT");
  assert.equal(payload.data.offerId, discovered.offers[0].id);
  assert.equal(count.reads, before.reads + 1);
  assert.equal(count.searches, before.searches);
});

test("catalog GET masks stale status, price, and accessibility; never fabricates facts or calls providers", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  let now = FIXTURE_TIME;
  const clock = () => now;
  const found = await search(controller(db, count, clock));
  const id = found.events[0].id;
  const cold = controller(db, count, clock);
  const before = { ...count };
  now = new Date(Date.parse(FIXTURE_TIME) + 120_001).toISOString();
  const justStale = (await (await cold.detail(id)).json()).data.event;
  assert.equal(justStale.offers[0].status, "UNKNOWN");
  assert.equal(justStale.offers[0].checkedAt, FIXTURE_TIME);
  assert.equal(justStale.offers[0].priceMax, 0);
  assert.equal(justStale.accessibility.status, "verified");
  now = new Date(Date.parse(FIXTURE_TIME) + 6 * 3600_000 + 1).toISOString();
  const stale = (await (await cold.detail(id)).json()).data.event;
  assert.equal(stale.offers[0].status, "UNKNOWN");
  assert.equal(stale.offers[0].priceMin, null);
  assert.equal(stale.offers[0].priceMax, null);
  assert.equal(stale.offers[0].currency, null);
  assert.deepEqual(stale.accessibility, {
    status: "unknown",
    details: null,
    evidenceIds: [],
  });
  assert.equal(stale.description, null);
  assert.equal(stale.registrationConditions, null);
  assert.ok(
    stale.evidence.every(
      (e: { retrievedAt: string }) => e.retrievedAt === FIXTURE_TIME,
    ),
  );
  assert.deepEqual(count, before);
});

test("gateway warns when catalog persistence quota is exhausted; missing snapshot is 404 with no fallback", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  assert.equal(
    await reserveQuota(db, "catalog-ingest", 200, FIXTURE_TIME, 200),
    true,
  );
  const result = await search(controller(db, count));
  assert.equal(result.events.length, 1);
  assert.deepEqual(result.persistedEventIds, []);
  assert.ok(result.warnings.includes("CATALOG_PERSISTENCE_INCOMPLETE"));
  const before = { ...count };
  await error(
    await controller(db, count).detail(result.events[0].id),
    404,
    "NOT_FOUND",
  );
  assert.deepEqual(count, before);
});

test("cold-start verification preserves C's corroboration guard and source quota across instances", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  const event = (await search(controller(db, count))).events[0];
  const statusEvidence = event.evidence.find(
    (e) => e.claim === "ticket_status",
  )!;
  assert.ok(statusEvidence);
  await persistCatalogEvent(
    db,
    {
      ...event,
      evidence: [
        ...event.evidence,
        {
          ...statusEvidence,
          id: "SYNTHETIC-RELATED",
          url: seller,
          sourceType: "authorized_seller",
        },
      ],
    },
    FIXTURE_TIME,
  );
  const cold = controller(db, count);
  const snapshot = (await (await cold.detail(event.id)).json()).data.event;
  assert.equal(snapshot.offers[0].status, "UNKNOWN");
  const verified = await cold.verify(request("verify", { eventId: event.id }));
  assert.equal(verified.status, 200);
  const data = (await verified.json()).data;
  assert.equal(data.status, "SOLD_OUT");
  assert.ok(data.evidence.some((e: {url:string;claim:string}) => e.url === seller && e.claim === "ticket_status"));
  assert.equal(
    await reserveQuota(db, "retrieval:source-operations", 80, FIXTURE_TIME, 78),
    true,
  );
  const before = { ...count };
  await error(
    await controller(db, count).verify(
      request("verify", { eventId: event.id }),
    ),
    429,
    "QUOTA_EXCEEDED",
  );
  await error(
    await controller(db, count).search(request("search", { locale: "vi" })),
    429,
    "QUOTA_EXCEEDED",
  );
  assert.deepEqual(count, before);
});

test("invalid inputs including SSRF targets never touch DB; absent/misconfigured or unavailable DB fails closed", async () => {
  const count = counters();
  let dbCalls = 0;
  const clock = () => FIXTURE_TIME;
  const service = createFixtureService(clock, count);
  const unavailable = createEventControllers({
    db: () => {
      dbCalls++;
      throw new WorkspaceError(
        "WORKSPACE_UNAVAILABLE",
        "Synthetic database unavailable.",
        503,
      );
    },
    service,
    clock,
  });
  assert.equal(dbCalls, 0); // construction is lazy
  await error(
    await unavailable.search(request("search", { locale: "bogus" })),
    400,
    "BAD_REQUEST",
  );
  for (const url of [
    "http://127.0.0.1/",
    "http://169.254.169.254/",
    "file:///etc/passwd",
    "http://metadata.internal/",
  ]) {
    await error(
      await unavailable.verify(request("verify", { officialUrl: url })),
      400,
      "BAD_REQUEST",
    );
  }
  for (const id of [
    "../etc",
    "event_",
    "event_" + "g".repeat(24),
    " " + validId,
  ])
    await error(await unavailable.detail(id), 400, "BAD_REQUEST");
  assert.equal(dbCalls, 0);
  await error(
    await unavailable.search(request("search", { locale: "vi" })),
    503,
    "SERVICE_UNAVAILABLE",
  );
  await error(
    await unavailable.verify(request("verify", { officialUrl: official })),
    503,
    "SERVICE_UNAVAILABLE",
  );
  await error(await unavailable.detail(validId), 503, "SERVICE_UNAVAILABLE");
  assert.equal(dbCalls, 3);
  const raw = createEventControllers({
    db: () => {
      throw new Error("Synthetic connection detail SECRET_DO_NOT_EXPOSE");
    },
    service,
    clock,
  });
  const rawFailure = await raw.search(request("search", { locale: "vi" }));
  assert.equal(rawFailure.status, 503);
  assert.doesNotMatch(await rawFailure.text(), /SECRET_DO_NOT_EXPOSE/);
  const db: WorkspaceDb = {
    async query() {
      throw new Error("Synthetic network failure SECRET_DO_NOT_EXPOSE");
    },
    async batch() {
      throw new Error("Synthetic network failure SECRET_DO_NOT_EXPOSE");
    },
  };
  const outage = controller(db, count);
  await error(
    await outage.search(request("search", { locale: "vi" })),
    503,
    "SERVICE_UNAVAILABLE",
  );
  await error(
    await outage.verify(request("verify", { eventId: validId })),
    503,
    "SERVICE_UNAVAILABLE",
  );
  await error(await outage.detail(validId), 503, "SERVICE_UNAVAILABLE");
  assert.deepEqual(count, { searches: 0, reads: 0 });
});

test("GET projection rejects unsupported status/access claims even if C's internal flags retain them", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  const event = (await search(controller(db, count))).events[0];
  const priceEvidence = event.evidence.find((e) => e.claim === "ticket_offer")!;
  assert.ok(priceEvidence);
  await persistCatalogEvent(
    db,
    {
      ...event,
      offers: [
        {
          ...event.offers[0],
          status: "AVAILABLE_VERIFIED",
          evidenceIds: [priceEvidence.id],
        },
      ],
      accessibility: {
        status: "verified",
        details: "Synthetic unsupported claim",
        evidenceIds: [priceEvidence.id],
      },
    },
    FIXTURE_TIME,
  );
  const result = (await (await controller(db, count).detail(event.id)).json())
    .data.event;
  assert.equal(result.offers[0].status, "UNKNOWN");
  assert.equal(result.offers[0].priceMax, 0);
  assert.equal(result.accessibility.status, "unknown");
  assert.equal(result.accessibility.details, null);
  const identity = event.evidence.find((e) => e.claim === "event_identity")!;
  await persistCatalogEvent(
    db,
    { ...event, offers: [{ ...event.offers[0], evidenceIds: [identity.id] }] },
    FIXTURE_TIME,
  );
  const noPrice = (await (await controller(db, count).detail(event.id)).json())
    .data.event;
  assert.equal(noPrice.offers[0].priceMin, null);
  assert.equal(noPrice.offers[0].priceMax, null);
});

test("actual dynamic route reads persisted event and returns canonical v1 errors without a provider call", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const now = () => new Date().toISOString();
  const count = counters();
  const event = (await search(controller(db, count, now))).events[0];
  configureWorkspaceDb(db); // existing C injection seam, isolated test process only
  const get = (id: string) =>
    GET(
      new Request(
        "https://fixture.example.org/api/events/" + encodeURIComponent(id),
      ),
      { params: Promise.resolve({ id }) },
    );
  const found = await get(event.id);
  assert.equal(found.status, 200);
  assert.equal((await found.json()).data.event.id, event.id);
  await error(await get(validId), 404, "NOT_FOUND");
  await error(await get("bad-id"), 400, "BAD_REQUEST");
  assert.deepEqual(count, { searches: 1, reads: 1 });
});


/** QA-01: current authority must be checked on all public catalog reads. */
test("QA-01: revoked organizer cannot remain an official ticket source on detail", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const count = counters();
  const found = await search(controller(db, count));
  assert.equal(found.events.length, 1);
  const event = found.events[0];
  assert.equal(event.officialUrl, official);
  const revoked = configuredTrust({});
  assert.equal(revoked.sourceType(official), "unknown");
  const listing = await queryCatalog(db, { locale: "vi" }, FIXTURE_TIME, { trust: revoked });
  assert.equal(listing.events.length, 0);
  const api = createEventControllers({
    db: () => db,
    clock: () => FIXTURE_TIME,
    catalogTrust: revoked,
    service: new EventService({ providers: [], trust: revoked }),
  });
  const response = await api.detail(event.id);
  if (response.status === 404) return;
  assert.equal(response.status, 200);
  const detail = (await response.json()).data.event;
  assert.equal(detail.officialUrl, null, "Revoked source must not still be presented as official");
  assert.ok(detail.offers.every((offer: { status: string; bookingUrl: string | null }) =>
    offer.status === "UNKNOWN" && offer.bookingUrl === null));
  assert.deepEqual(detail.evidence, []);
  assert.equal(detail.accessibility.status, "unknown");
  assert.ok(detail.offers.every((offer: { priceMax: number | null }) => offer.priceMax === null));
  const before = {...count};
  assert.equal((await api.verify(request("verify", {eventId:event.id}))).status,400);
  assert.deepEqual(count,before);
});
