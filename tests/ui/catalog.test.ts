import { test } from "node:test";
import { strict as assert } from "node:assert";
import { eventDetailPath } from "../../src/contracts/eventlink.ts";
import {
  isEventDetailFor,
  isSearch,
  isAssistant,
  isWatchlist,
} from "../../src/lib/validate.ts";
import { catalogPersistence } from "../../src/lib/persistence.ts";
import { assistantRequest } from "../../src/lib/assistant-history.ts";
const event = {
  id: "test",
  title: "TEST FIXTURE",
  category: "other",
  organizer: null,
  startsAt: null,
  endsAt: null,
  timezone: null,
  venue: null,
  city: null,
  country: null,
  officialUrl: null,
  offers: [],
  accessibility: { status: "unknown", details: null, evidenceIds: [] },
  evidence: [],
};
test("detail path encodes ID and response matches that ID", () => {
  assert.equal(eventDetailPath("a/b?c#d"), "/api/events/a%2Fb%3Fc%23d");
  assert.equal(isEventDetailFor("test")({ event }), true);
  assert.equal(isEventDetailFor("other")({ event }), false);
  assert.equal(
    isEventDetailFor("test")({ event: { ...event, description: {} } }),
    false,
  );
});
test("catalog persistence is additive and does not infer missing IDs", () => {
  const search = {
    events: [event],
    evidence: [],
    warnings: [],
    freshness: { checkedAt: null, stale: false },
  };
  assert.ok(isSearch(search));
  assert.ok(isSearch({ ...search, persistedEventIds: [] }));
  assert.equal(isSearch({ ...search, persistedEventIds: [42] }), false);
  assert.equal(catalogPersistence("test", undefined), "unknown");
  assert.equal(catalogPersistence("test", []), "unconfirmed");
  assert.equal(catalogPersistence("test", ["test"]), "confirmed");
  assert.equal(
    isAssistant({
      answer: "TEST FIXTURE",
      events: [],
      evidence: [],
      warnings: [],
      suggestedActions: [],
      toolTrace: [],
      persistedEventIds: null,
    }),
    false,
  );
  assert.equal(isWatchlist({ watches: [] }), true);
  assert.equal(isWatchlist({ watches: [], notifications: [] }), true);
  assert.equal(isWatchlist({ watches: [], notifications: [{}] }), false);
});
test("assistant history sends latest full pairs within actual byte and character bounds", () => {
  const turns = Array.from({ length: 20 }, (_, i) => ({
    question: "TEST " + i + "漢".repeat(1800),
    response: { answer: "答".repeat(3000) },
  }));
  const req = assistantRequest("TEST FIXTURE", turns, "vi");
  assert.ok(
    req.history.length > 0 &&
      req.history.length <= 12 &&
      req.history.length % 2 === 0,
  );
  assert.ok(req.history.at(-2)?.content.startsWith("TEST 19"));
  assert.ok(
    req.history.every(
      (m, i) =>
        m.role === (i % 2 === 0 ? "user" : "assistant") &&
        m.content.length <= 2500,
    ),
  );
  assert.ok(req.history.reduce((n, m) => n + m.content.length, 0) <= 14000);
  assert.ok(new TextEncoder().encode(JSON.stringify(req)).length <= 24576);
});
