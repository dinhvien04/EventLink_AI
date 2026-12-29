import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAssistant, runAssistant } from "../../src/server/ai/assistant.ts";
import { createAssistantController } from "../../src/server/ai/controller.ts";
import * as workers from "../../src/server/ai/workers-ai.ts";
import { eventFixture } from "../workspace/fixtures.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import type { Event, Locale } from "../../src/contracts/eventlink.ts";

const config = { account: "0".repeat(32), token: "fixture-only", model: "@cf/test/mock" };
const request = (message = "private fixture text") => new Request("https://example.test/api/assistant", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ message, history: [] }),
});
const turn = (name: string, args: object) => ({
  calls: [{ id: "a", type: "function" as const, function: { name, arguments: JSON.stringify(args) } }],
});
const free = { ...eventFixture({ id: "eligible", price: 0 }), category: "concert", startsAt: "2026-12-30T17:00:00Z" };
const paid = { ...eventFixture({ id: "excluded-paid" }), category: "concert", startsAt: free.startsAt };
const unknown = { ...paid, id: "excluded-unknown", offers: [{ ...paid.offers[0], priceMin: null, priceMax: null }] };

async function simulate(name: string, locale: Locale, constraints: object, events: Event[], warnings: string[] = []) {
  let query: Record<string, unknown> = {}, summary = "", rounds = 0;
  const input = parseAssistant({ locale, message: locale === "vi" ? "Tìm đêm nhạc miễn phí Hà Nội" : "Find free concerts in Hanoi", history: [], constraints });
  const result = await runAssistant(input, {
    definitions: [{ function: { name } }],
    async execute(_, args) {
      query = typeof args === "string" ? JSON.parse(args) : args as typeof query;
      return { events, evidence: events.flatMap(e => e.evidence), warnings, persistedEventIds: events.map(e => e.id) };
    },
  }, async messages => {
    if (!rounds++) return turn(name, { keyword: "concerts", city: "Hanoi" });
    summary = JSON.stringify(messages.filter(m => m.role === "tool"));
    return { calls: [] };
  }, async () => {}, new AbortController().signal);
  return { result, query, summary };
}

for (const locale of ["vi", "en"] as const) {
  for (const name of ["search_events", "search_concert_catalog"]) {
    test(locale + " " + name + " enforces filters before dispatch and before publishing evidence, cards, IDs and model summary", async () => {
      const filters = { city: "Hà Nội", freeOnly: true, categories: ["concert"], dateFrom: "2026-12-31", dateTo: "2026-12-31" };
      const mixed = { ...free, offers: [...free.offers, { ...paid.offers[0], id: "excluded-tier" }], evidence: [...free.evidence, ...paid.evidence] };
      const { result, query, summary } = await simulate(name, locale, filters, [
        mixed, paid, unknown,
        { ...free, id: "excluded-time", startsAt: "2026-12-31T17:00:00Z" },
        { ...free, id: "excluded-undated", startsAt: null },
        { ...free, id: "excluded-place", city: "Huế" },
        { ...free, id: "excluded-category", category: "sports" },
        { ...free, id: "excluded-proof", evidence: [] },
        { ...free, id: "excluded-range", offers: [{ ...free.offers[0], priceMax: 50000 }] },
      ]);
      assert.equal(query.city, filters.city);
      if (name === "search_events") {
        assert.equal(query.freeOnly, true);
        assert.deepEqual(query.categories, filters.categories);
        assert.equal(query.dateFrom, filters.dateFrom);
        assert.equal(query.dateTo, filters.dateTo);
      } else {
        assert.equal(query.from, filters.dateFrom);
        assert.equal(query.to, filters.dateTo);
        assert.equal("freeOnly" in query, false);
      }
      assert.deepEqual(result.events.map(e => e.id), ["eligible"]);
      assert.equal(result.events[0].offers.length, 1);
      assert.deepEqual(result.persistedEventIds, ["eligible"]);
      assert.match(result.answer, /1/);
      assert.match(summary, /eligible/);
      assert.doesNotMatch(JSON.stringify(result) + summary, /excluded/);
    });
    test(locale + " " + name + " accepts a supported VND ceiling only", async () => {
      const { result } = await simulate(name, locale, { maxBudget: 50000 }, [
        free, paid, unknown,
        { ...paid, id: "over", offers: [{ ...paid.offers[0], priceMax: 50001 }] },
        { ...paid, id: "foreign", offers: [{ ...paid.offers[0], currency: "USD" }] },
      ]);
      assert.deepEqual(result.events.map(e => e.id), [free.id, paid.id]);
    });
  }
  test(locale + " provider failure is distinct from an empty search", async () => {
    const { result } = await simulate("search_events", locale, {}, [], ["CATALOG_EMPTY", "CATALOG_PROVIDER_UNAVAILABLE"]);
    assert.match(result.answer, locale === "vi" ? /gián đoạn/ : /unavailable/);
    assert.doesNotMatch(result.answer, /Chưa tìm thấy|No matching event/);
  });
}

test("opt-in diagnosis reports only field names, missing config never starts a session", async t => {
  const logs = t.mock.method(console, "warn", () => {});
  let dbCalls = 0;
  const post = createAssistantController(() => { dbCalls++; throw Error("unexpected"); },
    () => workers.createWorkersAi(workers.modelConfig({ CLOUDFLARE_ACCOUNT_ID: config.account, EVENTLINK_AI_MODEL: config.model })));
  const response = await post(request());
  assert.equal(response.status, 503);
  assert.equal(dbCalls, 0);
  assert.equal(response.headers.has("set-cookie"), false);
  const body = await response.text();
  assert.match(body, /SERVICE_UNAVAILABLE/);
  assert.doesNotMatch(body, /CLOUDFLARE|EVENTLINK|private fixture/);
  const info = JSON.stringify(logs.mock.calls.map(c => c.arguments));
  assert.match(info, /EVENTLINK_AI_ENABLED/);
  assert.match(info, /CLOUDFLARE_AI_API_TOKEN/);
  assert.doesNotMatch(info, /private fixture|@cf\/test|00000000/);
});

test("provider status, malformed body and timeout map to safe HTTP errors", async t => {
  const logs = t.mock.method(console, "warn", () => {});
  const cases: [typeof fetch, number, string][] = [
    [async () => new Response(config.token, {status: 403}), 503, "provider"],
    [async () => new Response(config.token, {status: 429}), 429, "provider"],
    [async () => new Response(config.token, {status: 502}), 503, "provider"],
    [async () => new Response("invalid"), 502, "provider"],
    [async () => { throw new DOMException(config.token, "TimeoutError"); }, 504, "TIMEOUT"],
  ];
  for (const [fetcher, status, marker] of cases) {
    const db = new SqliteWorkspace();
    try {
      const post = createAssistantController(() => db, () => workers.createWorkersAi(config, fetcher));
      const response = await post(request());
      assert.equal(response.status, status);
      const log = JSON.stringify(logs.mock.calls.at(-1)?.arguments ?? []);
      assert.match(log, new RegExp(marker));
      assert.doesNotMatch(log + await response.text(), /fixture-only|private fixture text/);
    } finally { db.close(); }
  }
});

test("invalid and disabled configuration reports names only", () => {
  const issues = workers.configIssues({ EVENTLINK_AI_ENABLED: "0", CLOUDFLARE_ACCOUNT_ID: "bad-id",
    CLOUDFLARE_AI_API_TOKEN: "bad token", EVENTLINK_AI_MODEL: "other/provider" });
  assert.deepEqual(issues, { missing: [], invalid: ["EVENTLINK_AI_ENABLED", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_API_TOKEN", "EVENTLINK_AI_MODEL"] });
});

test("a stalled header or body hits the inner inference deadline without parent cancellation", async () => {
  const signal = new AbortController().signal;
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    for (const fetcher of [async () => new Promise<Response>(() => {}), async () => new Response(new ReadableStream())]) {
      const model = workers.createWorkersAi(config, fetcher, 15);
      await assert.rejects(model([], [], signal), { code: "TIMEOUT", status: 504 });
      assert.equal(signal.aborted, false);
    }
  } finally { clearTimeout(keepAlive); }
});

test("database boot and session errors are distinct in logs and do not invoke inference", async t => {
  const logs = t.mock.method(console, "warn", () => {});
  const model: workers.Model = async () => { assert.fail("unexpected inference"); };
  for (const stage of ["database", "session"]) {
    const fail = () => { throw new Error(config.token); };
    const post = createAssistantController(() => stage === "database" ? fail() : { query: fail, batch: fail }, () => model);
    const response = await post(request());
    assert.equal(response.status, 503);
    const log = JSON.stringify(logs.mock.calls.at(-1)?.arguments);
    assert.match(log, new RegExp(stage));
    assert.doesNotMatch(log + await response.text(), /fixture-only|private fixture text/);
  }
});

for (const [locale, workshop, budget] of [
  ["vi", "Tìm workshop công nghệ miễn phí tại Hà Nội trong tuần tới.",
    "Tìm hội chợ việc làm ở Hà Nội, tổng ngân sách gồm đi lại không quá 100.000 đồng."],
  ["en", "Find free technology workshops in Hanoi next week.",
    "Find career fairs in Hanoi with a total budget including transport under VND 100,000."],
] as const) {
  test(locale + " quick prompts constrain a valid Workers AI response without trusting model prose", async t => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-27T17:01:00Z") });
    for (const message of [workshop, budget]) {
      const isFree = message === workshop;
      let calls = 0;
      const model = workers.createWorkersAi(config, async () => Response.json({
        choices: [{ finish_reason: "stop", message: { role: "assistant", content: "not verified" } }],
      }));
      const category = isFree ? "education" : "career";
      const result = await runAssistant(parseAssistant({ message, history: [], locale }), {
        definitions: [{ function: { name: "search_events" } }],
        async execute(_, args) {
          calls++;
          const q = args as Record<string, unknown>;
          assert.equal(q.city, "Hà Nội");
          assert.deepEqual(q.categories, [category]);
          if (isFree) {
            assert.equal(q.freeOnly, true);
            assert.equal(q.dateFrom, "2027-01-04");
            assert.equal(q.dateTo, "2027-01-10");
          } else assert.equal(q.maxBudget, locale === "vi" ? 100000 : 99999);
          return { events: [free, paid, unknown].map(e => ({ ...e, category, startsAt: "2027-01-04T02:00:00Z" })) };
        },
      }, model, async () => {}, new AbortController().signal);
      assert.equal(calls, 1);
      assert.deepEqual(result.events.map(e => e.id), isFree ? [free.id] : [free.id, paid.id]);
      assert.doesNotMatch(result.answer, /not verified/);
      if (!isFree) assert.match(result.answer, /đi lại|Transport costs/);
    }
  });
}

test("SQLite gateway and real concert tool enforce the same user filters when the model contradicts them", async () => {
  const { persistCatalogEvent } = await import("../../src/server/db/catalog.ts");
  const { createWorkspaceEventGateway } = await import("../../src/server/db/event-gateway.ts");
  const { searchConcertCatalogTool } = await import("../../src/server/db/concerts/ai-tool.ts");
  const { EventService } = await import("../../src/server/events/service.ts");
  const { T0 } = await import("../workspace/fixtures.ts");
  const db = new SqliteWorkspace();
  try {
    for (const [i, price] of [0, 50000].entries()) {
      const event = eventFixture({ id: "event_" + String(i).padStart(24, "0"), price });
      event.title = "Concert TEST ONLY " + i;
      event.category = "concert";
      event.evidence.push({ ...event.evidence[0], id: "identity-" + i, claim: "event_identity" });
      await persistCatalogEvent(db, event, T0);
    }
    const service = new EventService();
    let external = 0;
    service.searchEvents = async () => { external++; throw Error("Unexpected provider"); };
    const gateway = createWorkspaceEventGateway(db, service, () => T0, { catalogFirst: true });
    for (const name of ["search_events", "search_concert_catalog"]) {
      const input = parseAssistant({ message: "Tìm đêm nhạc miễn phí Hà Nội", history: [],
        constraints: { city: "Hà Nội", freeOnly: true, categories: ["concert"], maxBudget: 0 } });
      let rounds = 0;
      const result = await runAssistant(input, {
        definitions: [{ function: { name } }],
        async execute(_, args) {
          return name === "search_events" ? gateway.searchEvents(args) : searchConcertCatalogTool(db, args, T0);
        },
      }, async () => rounds++ ? { calls: [] } : turn(name, name === "search_events"
        ? { city: "Huế", categories: ["sports"], freeOnly: false, maxBudget: 50000 } : { city: "Huế" }),
      async () => {}, new AbortController().signal);
      assert.equal(external, 0);
      assert.deepEqual(result.events.map(e => e.offers[0].priceMax), [0], name + JSON.stringify(result.toolTrace));
      assert.deepEqual(result.persistedEventIds, [result.events[0].id]);
    }
  } finally { db.close(); }
});

test("partial catalog results stay visible with an outage notice when the follow-up fails", async () => {
  const input = parseAssistant({ message: "concert", history: [], locale: "en", constraints: { freeOnly: true } });
  let rounds = 0;
  const result = await runAssistant(input, {
    definitions: [{ function: { name: "search_events" } }],
    async execute() { return { events: [free, paid], warnings: ["CATALOG_PROVIDER_UNAVAILABLE"] }; },
  }, async () => {
    if (rounds++) throw new Error(config.token);
    return turn("search_events", { freeOnly: false });
  }, async () => {}, new AbortController().signal);
  assert.match(result.answer, /Found 1/);
  assert.match(result.answer, /unavailable/);
  assert.deepEqual(result.warnings, ["CATALOG_PROVIDER_UNAVAILABLE", "AI_FOLLOWUP_UNAVAILABLE"]);
  assert.doesNotMatch(JSON.stringify(result), /excluded-paid|fixture-only/);
});
