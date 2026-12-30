import test from "node:test";
import assert from "node:assert/strict";
import {
  constraints,
  defaults,
  readPreferences,
  storePreferences,
  type Preferences,
} from "../../src/lib/preferences.ts";
import { recommend, selectPicks } from "../../src/lib/recommendations.ts";
import { catalogQueryParams } from "../../src/server/db/catalog-search.ts";
import { fixture, now } from "./personalization-fixture.ts";

const clock = Date.parse(now);
function picks(
  events: ReturnType<typeof fixture>[],
  patch: Partial<Preferences> = {},
) {
  const p = { ...defaults, ...patch };
  return selectPicks(
    events.map((event) => ({ event, persisted: true, origin: "catalog" })),
    p,
    constraints(p, "vi", clock),
    clock,
  );
}
test("ICT dates roll over at midnight and Sunday does not include next weekend", () => {
  const weekend = { ...defaults, time: "weekend" as const };
  assert.deepEqual(constraints(weekend, "en", clock), {
    locale: "en",
    dateFrom: "2027-01-02",
    dateTo: "2027-01-03",
  });
  assert.equal(
    constraints(weekend, "en", Date.parse("2027-01-02T17:00:00Z")).dateFrom,
    "2027-01-03",
  );
  assert.equal(picks([fixture()], { time: "today" }).length, 0);
  assert.equal(picks([fixture()], { time: "evening" }).length, 1);
  assert.equal(
    picks([{ ...fixture(), startsAt: "2027-01-02T10:59:59Z" }], {
      time: "evening",
    }).length,
    0,
  );
});
test("expired, undated, ambiguous and unsupported events cannot fill empty slots", () => {
  const event = fixture();
  assert.equal(
    picks([
      { ...event, startsAt: null },
      { ...event, startsAt: "2027-01-02T18:00:00" },
      { ...event, startsAt: "2026-12-31T12:00:00Z" },
      { ...event, startsAt: "2027-01-01T12:00:00Z", endsAt: now },
      { ...event, endsAt: "bad" },
      { ...event, evidence: [] },
      {
        ...event,
        evidence: [{ ...event.evidence[0], url: "javascript:void(0)" }],
      },
      {
        ...event,
        evidence: [{ ...event.evidence[0], retrievedAt: event.startsAt! }],
      },
    ]).length,
    0,
  );
});
test("bilingual aliases, exact filters and bounded unique picks", () => {
  const list = [
    fixture(),
    ...Array.from({ length: 8 }, (_, i) => fixture("fixture-" + i)),
  ];
  const selected = picks(list, {
    city: "Hanoi",
    categories: ["education", "concert"],
  });
  assert.equal(selected.length, 5);
  assert.equal(new Set(selected.map((p) => p.event.id)).size, 5);
  assert.equal(picks(list, { city: "HCM" }).length, 0);
  assert.equal(picks(list, { categories: ["career"] }).length, 0);
  assert.equal(
    picks([{ ...fixture(), city: "TP. Hồ Chí Minh" }], { city: "Saigon" })
      .length,
    1,
  );
});
test("missing prices stay unknown, require a linked fresh full range for price filters", () => {
  const e = fixture();
  const offer = e.offers[0];
  const missing = { ...e, offers: [] };
  assert.equal(picks([missing])[0].offer, undefined);
  assert.equal(picks([missing], { admission: "free" }).length, 0);
  assert.equal(picks([e], { budget: "89999" }).length, 0);
  assert.equal(picks([e], { budget: "90000", admission: "paid" }).length, 1);
  for (const patch of [
    { priceMax: null },
    { priceMin: -1 },
    { priceMin: 100000 },
    { currency: "USD" },
    { checkedAt: "2027-01-01T09:30:00Z" },
    { evidenceIds: ["accessibility"] },
  ])
    assert.equal(
      picks([{ ...e, offers: [{ ...offer, ...patch }] }], { budget: "200000" })
        .length,
      0,
    );
  const free = { ...e, offers: [{ ...offer, priceMin: 0, priceMax: 0 }] };
  assert.equal(picks([free], { admission: "paid" }).length, 0);
  assert.equal(picks([free], { admission: "free", budget: "0" }).length, 1);
  assert.equal(
    picks(
      [
        {
          ...free,
          evidence: e.evidence.map((x) => ({ ...x, sourceType: "secondary" })),
        },
      ],
      { admission: "free" },
    ).length,
    0,
  );
});
test("verified access requires specific evidence and does not infer suitability", () => {
  const e = fixture();
  const p = { access: "wheelchair" as const };
  assert.equal(picks([e], p).length, 1);
  assert.equal(
    picks(
      [
        {
          ...e,
          accessibility: { ...e.accessibility, details: "TEST fixture" },
        },
      ],
      p,
    ).length,
    0,
  );
  assert.equal(
    picks(
      [
        {
          ...e,
          accessibility: {
            ...e.accessibility,
            evidenceIds: ["event_identity"],
          },
        },
      ],
      p,
    ).length,
    0,
  );
  assert.equal(
    picks(
      [{ ...e, accessibility: { ...e.accessibility, status: "unknown" } }],
      p,
    ).length,
    0,
  );
});
test("catalog-only honors server parser and bounds sparse or repeated cursors", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (path: string) => {
    const { search, limit } = catalogQueryParams(
      new URL(path, "https://example.test"),
    );
    assert.equal(search.city, "Hà Nội");
    assert.deepEqual(search.categories, ["concert", "career"]);
    assert.equal(limit, 20);
    assert.equal(search.maxBudget, 0);
    assert.equal(search.freeOnly, true);
    calls++;
    return Response.json({
      ok: true,
      data: {
        events: [],
        freshness: { checkedAt: null, stale: true },
        evidence: [],
        warnings: [],
        nextCursor: Buffer.from(JSON.stringify([null, "test"])).toString(
          "base64url",
        ),
      },
    });
  });
  const data = await recommend(
    {
      ...defaults,
      city: "Hà Nội",
      categories: ["concert", "career"],
      budget: "0",
      admission: "free",
      access: "verified",
    },
    "vi",
    new AbortController().signal,
    true,
  );
  assert.equal(calls, 2);
  assert.equal(data.incomplete, true);
});
test("abort never restarts with a catalog request", async (t) => {
  const abort = new AbortController();
  const calls = t.mock.method(globalThis, "fetch", async () => {
    abort.abort();
    throw Error("TEST FIXTURE");
  });
  await assert.rejects(recommend(defaults, "vi", abort.signal));
  assert.equal(calls.mock.callCount(), 1);
});
test("invalid or blocked preference storage fails closed", () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () =>
          JSON.stringify({ ...defaults, categories: ["invented"] }),
        setItem: () => {
          throw Error("TEST FIXTURE blocked");
        },
      },
    });
    assert.equal(readPreferences(), null);
    assert.equal(storePreferences(defaults), false);
    assert.equal(storePreferences(null), false);
  } finally {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
