import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import { EventService } from "../../src/server/events/service.ts";
import { createEventControllers } from "../../src/server/events/controller.ts";
import {
  eventToolDefinitions,
  executeEventTool,
} from "../../src/server/events/tools.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { configuredLimits, LimitGate } from "../../src/server/search/limits.ts";
import { RetrievalError } from "../../src/server/search/types.ts";
import {
  fixtureEvent,
  fixturePage,
  FIXTURE_NOW,
  FIXTURE_TIME,
  official,
  untrusted,
  seller,
} from "./fixtures.ts";
// Integration: fake provider and page boundary only. Real validation, search, normalization, source authority, tools and controllers.
function fixtureService() {
  let reads = 0;
  let unavailable = false;
  let changed = false;
  const service = new EventService({
    now: () => FIXTURE_NOW,
    trust: configuredTrust({
      EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: "organizer.fixture.example.org",
      EVENTLINK_AUTHORIZED_SELLER_HOSTS: "seller.fixture.example.org",
    }),
    gate: new LimitGate(configuredLimits({})),
    providers: [
      {
        name: "serper",
        async search() {
          throw new RetrievalError("RATE_LIMIT", 60000);
        },
      },
      {
        name: "tavily",
        async search() {
          return [
            {
              url: official,
              title: "SYNTHETIC FIXTURE",
              snippet: "This is not real data",
              provider: "tavily",
              retrievedAt: FIXTURE_TIME,
            },
          ];
        },
      },
    ],
    reader: async (url, budget) => {
      budget.useRead();
      reads++;
      if (unavailable) throw new RetrievalError("UNAVAILABLE");
      return fixturePage(
        changed
          ? fixtureEvent({
              offers: {
                "@type": "Offer",
                name: "General registration",
                price: 0,
                priceCurrency: "VND",
                availability: "SoldOut",
              },
            })
          : fixtureEvent(),
        url,
      );
    },
  });
  return {
    service,
    reads: () => reads,
    fail: () => {
      unavailable = true;
    },
    change: () => {
      changed = true;
    },
  };
}
test("search -> verification -> changed status -> outage, no stale ticket fallback", async () => {
  const f = fixtureService();
  const search = await f.service.searchEvents({
    locale: "vi",
    freeOnly: true,
    city: "Hà Nội",
  });
  assert.equal(search.events.length, 1);
  assert.equal(search.events[0].offers[0].status, "UNKNOWN");
  assert.ok(search.warnings.includes("SERPER_RATE_LIMIT"));
  const e = search.events[0],
    ref = {
      eventId: e.id,
      officialUrl: e.officialUrl!,
      offerId: e.offers[0].id,
    };
  assert.equal(
    (await f.service.verifyTicketAvailability(ref)).status,
    "AVAILABLE_VERIFIED",
  );
  f.change();
  assert.equal(
    (await f.service.verifyTicketAvailability(ref)).status,
    "SOLD_OUT",
  );
  f.fail();
  const unknown = await f.service.verifyTicketAvailability(ref);
  assert.equal(unknown.status, "UNKNOWN");
  assert.equal(unknown.checkedAt, null);
  assert.equal(f.reads(), 4);
});
test("verify unknown source and mismatched event/offer; never requests unreviewed host", async () => {
  const f = fixtureService();
  assert.equal(
    (await f.service.verifyTicketAvailability({ officialUrl: untrusted }))
      .status,
    "UNKNOWN",
  );
  assert.equal(f.reads(), 0);
  assert.equal(
    (
      await f.service.verifyTicketAvailability({
        officialUrl: official,
        eventId: "event_" + "a".repeat(24),
      })
    ).status,
    "UNKNOWN",
  );
  assert.equal(
    (
      await f.service.verifyTicketAvailability({
        officialUrl: official,
        offerId: "offer_" + "f".repeat(24),
      })
    ).status,
    "UNKNOWN",
  );
});
test("API contract status, envelope, no-provider failure, strict input validation", async (t) => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  const f = fixtureService(),
    api = createEventControllers({
      service: f.service,
      db: () => db,
      clock: () => FIXTURE_TIME,
    });
  const request = (body: unknown) =>
    new Request("https://fixture.example.org/api/events/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const ok = await api.search(request({ locale: "vi", city: "Hà Nội" }));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  for (const body of [
    { locale: "x" },
    { locale: "vi", dateFrom: "2027-02-30" },
    { locale: "vi", maxBudget: -1 },
    { locale: "vi", providerKey: "fake" },
    { keyword: "X".repeat(17000) },
  ]) {
    const bad = await api.search(request(body));
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, "BAD_REQUEST");
  }
  const empty = createEventControllers({
    service: new EventService({ providers: [] }),
    db: () => db,
    clock: () => FIXTURE_TIME,
  });
  const failure = await empty.search(request({ locale: "vi" }));
  assert.equal(failure.status, 503);
  assert.equal((await failure.json()).error.code, "SERVICE_UNAVAILABLE");
  const unknown = await api.verify(
    request({ officialUrl: "http://127.0.0.1/" }),
  );
  assert.equal(unknown.status, 400);
});
test("function tool schemas and strict compare, read, official-source dispatch", async () => {
  const f = fixtureService();
  assert.equal(eventToolDefinitions.length, 5);
  const result = (await executeEventTool(
    "find_official_source",
    { eventName: "SYNTHETIC FIXTURE: Workshop cộng đồng", city: "Hà Nội" },
    f.service,
  )) as { events: unknown[] };
  assert.equal(result.events.length, 1);
  const page = (await executeEventTool(
    "read_webpage",
    { url: official },
    f.service,
  )) as { untrusted: boolean };
  assert.equal(page.untrusted, true);
  const compared = (await executeEventTool(
    "compare_tickets",
    { tickets: [{ officialUrl: official }, { officialUrl: untrusted }] },
    f.service,
  )) as { tickets: { verification: { status: string } }[] };
  assert.equal(compared.tickets[0].verification.status, "AVAILABLE_VERIFIED");
  assert.equal(compared.tickets[1].verification.status, "UNKNOWN");
  await assert.rejects(
    executeEventTool(
      "compare_tickets",
      { tickets: [{ officialUrl: official }] },
      f.service,
    ),
  );
  await assert.rejects(
    executeEventTool("search_events", { unknownField: true }, f.service),
  );
  await assert.rejects(executeEventTool("delete_all", {}, f.service));
});
test("redirect from reviewed host to unreviewed source never verifies", async () => {
  const service = new EventService({
    now: () => FIXTURE_NOW,
    trust: configuredTrust({
      EVENTLINK_OFFICIAL_ORGANIZER_HOSTS: "organizer.fixture.example.org",
    }),
    reader: async () => fixturePage(fixtureEvent(), seller),
  });
  const result = await service.verifyTicketAvailability({
    officialUrl: official,
  });
  assert.equal(result.status, "UNKNOWN");
  assert.ok(result.warnings.includes("REDIRECT_SOURCE_UNVERIFIED"));
});
