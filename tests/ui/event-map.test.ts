import test from "node:test";
import assert from "node:assert/strict";
import {
  distanceKm,
  venuePoint,
  mapRows,
  defaults,
  scheduleState,
  directions,
  groupPoints,
  type MapEvent,
} from "../../src/lib/event-map.ts";

const now = Date.parse("2026-12-31T12:00:00Z");
const sourceUrl = "https://test.example.org/fixture";
const point = { latitude: 21, longitude: 105, sourceUrl };
// Synthetic event and positions. These coordinates are NOT real venue data.
const event: MapEvent = {
  id: "fixture",
  title: "TEST FIXTURE",
  venue: "TEST Mỹ Đình",
  city: "Hà Nội",
  country: "VN",
  category: "concert",
  startsAt: "2026-12-31T17:00:00Z",
  endsAt: null,
  timezone: null,
  organizer: null,
  officialUrl: sourceUrl,
  coordinates: point,
  offers: [],
  accessibility: { status: "unknown", details: null, evidenceIds: [] },
  evidence: [],
};
test("no estimated coordinates, no untrusted links or private origin in directions", () => {
  assert.deepEqual(venuePoint(event), point);
  // A removed location must not resurrect a coordinate from another projection.
  assert.equal(venuePoint({ ...event, location: null }), null);
  assert.equal(venuePoint({
    ...event, location: { ...point, sourceUrl: "http://test.example.org", verifiedAt: "2026-12-31T12:00:00Z", distanceKm: null },
  }), null);
  for (const coordinates of [
    null,
    { ...point, latitude: NaN },
    { ...point, longitude: 0 },
    { ...point, sourceUrl: "javascript:alert(1)" },
  ])
    assert.equal(venuePoint({ ...event, coordinates }), null);
  const params = new URL(directions(point)).searchParams;
  assert.equal(params.get("destination"), "21,105");
  assert.equal(params.has("origin"), false);
});
test("spherical distance, exact radius, nearest first, unknown locations only in general list", () => {
  const missing = { ...event, id: "unknown", coordinates: null };
  const near = {
    ...event,
    id: "near",
    coordinates: { ...point, latitude: 21.01 },
  };
  const far = {
    ...event,
    id: "far",
    coordinates: { ...point, latitude: 21.1 },
  };
  assert.ok(Math.abs(distanceKm(point, far.coordinates) - 11.1195) < 0.001);
  const list = [far, missing, near, event, event];
  assert.deepEqual(
    mapRows(list, defaults, now).map((x) => x.event.id),
    ["far", "unknown", "near", "fixture"],
  );
  assert.deepEqual(
    mapRows(list, defaults, now, point, 2).map((x) => x.event.id),
    ["fixture", "near"],
  );
});
test("matches city, district and date in ICT, never infers missing price or availability", () => {
  for (const search of ["my dinh", "Hanoi", "Hà Nội"])
    assert.equal(
      mapRows([event], { ...defaults, search, date: "2027-01-01" }, now).length,
      1,
    );
  for (const change of [
    { category: "sports" },
    { date: "2026-12-31" },
    { budget: "0" },
    { search: "Huế" },
  ])
    assert.equal(mapRows([event], { ...defaults, ...change }, now).length, 0);
  assert.equal(
    mapRows(
      [
        {
          ...event,
          startsAt: "2026-12-30T12:00:00Z",
          endsAt: new Date(now).toISOString(),
        },
      ],
      defaults,
      now,
    ).length,
    0,
  );
});
test("explicit official cancellation only, never infer cancellation from ticket stock", () => {
  const evidence = {
    id: "e",
    url: sourceUrl,
    title: "TEST",
    retrievedAt: new Date(now - 1000).toISOString(),
    sourceType: "official_organizer" as const,
    claim: "event_lifecycle",
    excerpt: "eventStatus=EventCancelled",
    limitations: null,
  };
  const cancelled = { ...event, evidence: [evidence] };
  assert.equal(scheduleState(cancelled, now), "cancelled");
  assert.equal(mapRows([cancelled], defaults, now).length, 0);
  assert.equal(
    scheduleState(
      { ...event, evidence: [{ ...evidence, sourceType: "secondary" }] },
      now,
    ),
    null,
  );
  assert.equal(
    scheduleState(
      {
        ...event,
        evidence: [
          { ...evidence, claim: "ticket_status", excerpt: "SOLD_OUT" },
        ],
      },
      now,
    ),
    null,
  );
});
test("nearby pins cluster in screen space without losing simultaneous performances", () => {
  const pins = [
    { x: 1, y: 1 },
    { x: 1, y: 1 },
    { x: 10, y: 10 },
    { x: 80, y: 80 },
  ];
  assert.deepEqual(
    groupPoints(pins).map((g) => g.length),
    [3, 1],
  );
});
