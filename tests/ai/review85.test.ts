import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { concierge, type ChatTurn } from "../../src/lib/concierge-runtime.ts";
import type { Event } from "../../src/contracts/eventlink.ts";

const now = Date.parse("2027-01-01T08:00:00Z");
const ask = (q: string, history: ChatTurn[] = []) =>
  concierge(q, history, "vi", new AbortController().signal);
function catalog(t: TestContext, events: Event[] = []) {
  t.mock.method(Date, "now", () => now);
  const queries: URLSearchParams[] = [];
  t.mock.method(globalThis, "fetch", async (path: string) => {
    if (path.startsWith("/api/events/"))
      return Response.json({
        ok: true,
        data: { event: events.find((e) => path.endsWith("/" + e.id)) },
      });
    assert.ok(path.startsWith("/api/catalog/events?"), path);
    queries.push(new URL(path, "https://fixture.test").searchParams);
    return Response.json({
      ok: true,
      data: {
        events,
        evidence: [],
        persistedEventIds: events.map((e) => e.id),
        warnings: [],
        freshness: { checkedAt: null, stale: true },
        nextCursor: null,
      },
    });
  });
  return queries;
}
test("P0 supplied OCP district and province trigger a search", async (t) => {
  const queries = catalog(t);
  const out = await ask("OCP2 Hưng Yên tối nay có concert nào?");
  assert.equal(queries[0]?.get("city"), "Hưng Yên");
  assert.equal(queries[0].get("keyword"), "Ocean Park 2");
  assert.equal(out.local?.turn.evening, true);
  assert.doesNotMatch(out.response.answer, /thêm tỉnh/);
});
test("P0 parking extracts the named show, venue and explicit day without inventing a lot", async (t) => {
  const queries = catalog(t);
  const out = await ask(
    "Concert ABC ở Mỹ Đình ngày 20/02/2027 có chỗ gửi xe không?",
  );
  assert.equal(queries[0]?.get("dateFrom"), "2027-02-20");
  assert.match(queries[0].get("keyword")!, /abc/i);
  assert.equal(out.local?.turn.near, "my dinh");
  assert.match(out.response.answer, /chưa xác minh/i);
  assert.doesNotMatch(out.response.answer, /ngày nào|sự kiện nào|\d+ ?đ/);
});
test("P0 clarification fills city without replacing the search", async (t) => {
  const queries = catalog(t);
  const first = await ask("OCP2 tối nay có concert miễn phí nào?");
  assert.equal(queries.length, 0);
  const second = await ask("Hưng Yên.", [first]);
  assert.deepEqual(Object.fromEntries(queries[0]), {
    limit: "20",
    locale: "vi",
    city: "Hưng Yên",
    keyword: "Ocean Park 2",
    dateFrom: "2027-01-01",
    dateTo: "2027-01-01",
    freeOnly: "true",
    categories: "concert",
  });
  assert.equal(second.local?.turn.evening, true);
});

import { parseTurn } from "../../src/lib/concierge.ts";
import { requestFor, shortlist } from "../../src/lib/concierge-actions.ts";
import { assistantRequest } from "../../src/lib/assistant-history.ts";
import { fixture } from "../ui/personalization-fixture.ts";
function fresh(id: string) {
  const e = fixture(id);
  e.venue = "SVĐ Mỹ Đình";
  for (const proof of e.evidence)
    proof.retrievedAt = new Date(now).toISOString();
  e.offers[0].checkedAt = new Date(now).toISOString();
  e.offers[0].priceMin = e.offers[0].priceMax = 0;
  return e;
}
test("nine turns keep order and constraints until replaced or reset", async (t) => {
  const queries = catalog(t, [fresh("first"), fresh("second")]);
  const hist: ChatTurn[] = [];
  const send = async (q: string) => {
    const out = await ask(q, hist);
    hist.push(out);
    return out;
  };
  await send("Tìm concert Hà Nội cuối tuần này");
  await send("Miễn phí thôi");
  const list = await send("Gần Mỹ Đình á");
  assert.equal(list.response.events.length, 2);
  assert.equal(queries.at(-1)?.get("dateTo"), "2027-01-03");
  const chosen = await send("Cái thứ hai còn vé không?");
  assert.equal(chosen.local?.selected, list.response.events[1].id);
  assert.match(chosen.response.answer, /chưa xác minh tồn vé/i);
  const quote = await send("Đi hai người hết bao nhiêu?");
  assert.match(quote.response.answer, /2 người .*0 ₫/);
  assert.equal(quote.local?.selected, chosen.local?.selected);
  assert.equal(quote.local?.events.length, 2);
  const next = await send("Thế còn tuần sau?");
  assert.equal(next.local?.turn.dateFrom, "2027-01-04");
  assert.equal(next.local?.turn.near, "my dinh");
  assert.equal(next.local?.selected, undefined);
  const moved = await send("Đổi sang Đà Nẵng đi");
  assert.equal(moved.local?.turn.near, undefined);
  assert.equal(moved.local?.turn.freeOnly, true);
  assert.equal(moved.local?.turn.city, "Đà Nẵng");
  const clear = await send("Bỏ giới hạn ngân sách");
  assert.equal(clear.local?.turn.freeOnly, undefined);
  assert.equal(clear.local?.turn.people, 2);
  const reset = await send("Tìm lại từ đầu");
  assert.equal(reset.local?.turn.city, undefined);
  assert.equal(reset.local?.turn.people, 1);
  assert.deepEqual(reset.local?.events, []);
});
for (const [input, n] of [
  ["OCP1", 1],
  ["OCP 2", 2],
  ["OCP-3", 3],
  ["Vinhomes Ocean Park II", 2],
  ["oceanpark ba", 3],
  ["Ocean Park I", 1],
] as const)
  test(input + " pending province + price and venue isolation", async (t) => {
    const queries = catalog(t);
    const first = await ask(input + " concert dưới 500k tối nay");
    assert.deepEqual(first.local?.turn.pending, ["city"]);
    await ask(n === 1 ? "Hà Nội" : "Hưng Yên", [first]);
    assert.equal(queries[0].get("keyword"), "Ocean Park " + n);
    assert.equal(queries[0].get("maxBudget"), "499999");
    const e = fresh("test");
    e.venue = "Ocean Park " + ((n % 3) + 1);
    assert.equal(shortlist([e], parseTurn(input, now), now).length, 0);
  });
for (const [input, field, value] of [
  ["consert hn", "categories", ["concert"]],
  ["hcm", "city", "Hồ Chí Minh"],
  ["free thui", "freeOnly", true],
  ["0 đồng", "freeOnly", true],
  ["trả phí", "paidOnly", true],
  ["bỏ lọc miễn phí", "freeOnly", undefined],
  ["dưới 1,5 triệu", "maxBudget", 1499999],
  ["700 nghin", "maxBudget", 700000],
  ["tối mai", "dateFrom", "2027-01-02"],
  ["ngày kia", "dateTo", "2027-01-03"],
  ["cuối tuần sau", "dateFrom", "2027-01-09"],
  ["20/02/2027 - 22/02/2027", "dateTo", "2027-02-22"],
  ["31/02/2027", "intent", "clarify"],
  ["bỏ lọc ngày", "dateFrom", undefined],
  ["bỏ địa điểm", "near", undefined],
  ["xe lăn", "wheelchair", true],
  ["không cần xe lăn", "wheelchair", undefined],
  ["ca sĩ Sơn Tùng", "artist", "son tung"],
  ["bỏ lọc nghệ sĩ", "artist", undefined],
  ["vé VIP", "ticketType", "vip"],
  ["vé ngồi", "ticketType", "seated"],
  ["mọi hạng vé", "ticketType", undefined],
  ["show cho 3 người", "people", 3],
  ["cái thứ 2", "index", 1],
  ["toàn quốc", "city", undefined],
  ["đổi sang workshop", "artist", undefined],
  ["bỏ ngân sách", "maxBudget", undefined],
] as const)
  test("follow-up " + input, () => {
    const prior = parseTurn(
      "concert HN gần Mỹ Đình tối nay ca sĩ Lan vé GA 200k xe lăn",
      now,
    );
    assert.deepEqual(parseTurn(input, now, prior)[field], value);
  });
test("group cap remains private and split once", () => {
  const turn = parseTurn(
    "2 người",
    now,
    parseTurn("concert hn 500k xe lăn", now),
  );
  assert.equal(requestFor(turn).query.maxBudget, 250000);
  assert.ok(!("wheelchair" in requestFor(turn).query));
});
test("parking collects the missing fields in either turn", async (t) => {
  const queries = catalog(t);
  const a = await ask("Mỹ Đình có chỗ gửi xe máy không?");
  assert.deepEqual(a.local?.turn.pending, ["event", "date"]);
  const b = await ask("Concert ABC", [a]);
  assert.deepEqual(b.local?.turn.pending, ["date"]);
  const c = await ask("20/02/2027", [a, b]);
  assert.equal(queries[0].get("keyword"), "abc");
  assert.equal(c.local?.turn.near, "my dinh");
});
test("only sourced official parking references can be linked", async (t) => {
  const e = fresh("abc");
  e.evidence.push({ ...e.evidence[0], id: "parking", claim: "parking" });
  catalog(t, [e]);
  const out = await ask(
    "concert ABC ở Mỹ Đình ngày 02/01/2027 có chỗ gửi xe không?",
  );
  assert.ok(out.response.answer.includes(e.officialUrl!));
  assert.doesNotMatch(out.response.answer, /\d+ ₫/);
});
test("reset and an unrelated session cannot reuse a private list or model text", async (t) => {
  catalog(t);
  const personal = await ask("OCP3 miễn phí tối nay");
  const other = await ask("cái thứ hai còn vé không?");
  assert.equal(other.local?.turn.near, undefined);
  const reset = await ask("tìm lại từ đầu", [personal]);
  assert.deepEqual(
    assistantRequest(
      "hỏi tiếp",
      [{ question: "old", response: { answer: "private" } }, personal, reset],
      "vi",
    ).history,
    [],
  );
});
test("a numeric answer to a group quote selects a specific paid event", async (t) => {
  const events = [fresh("A"), fresh("B")];
  events[1].offers[0].priceMin = events[1].offers[0].priceMax = 70000;
  catalog(t, events);
  const list = await ask("concert HN");
  const question = await ask("Đi 2 người hết bao nhiêu?", [list]);
  assert.deepEqual(question.local?.turn.pending, ["selection"]);
  const number = 1 + list.response.events.findIndex((e) => e.id === "B");
  const result = await ask(String(number), [list, question]);
  assert.equal(result.local?.selected, "B");
  assert.match(result.response.answer, /140\.000 ₫/);
});
test("stock question can resume after picking a result", async (t) => {
  catalog(t, [fresh("A"), fresh("B")]);
  const first = await ask("concert HN");
  const question = await ask("còn vé không?", [first]);
  const result = await ask("số 2", [first, question]);
  assert.equal(result.local?.selected, first.response.events[1].id);
  assert.match(result.response.answer, /chưa xác minh tồn vé/i);
});
test("a selected show is not evidence for another day", async (t) => {
  const queries = catalog(t, [fresh("A")]);
  const first = await ask("concert HN");
  const out = await ask("ngày 03/01/2027 gửi xe thế nào?", [first]);
  assert.equal(queries.at(-1)?.get("dateFrom"), "2027-01-03");
  assert.deepEqual(out.response.events, []);
});
test("model results can be referenced without losing public model history", async (t) => {
  const event = fresh("A");
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async (path: string) =>
    Response.json({
      ok: true,
      data:
        path === "/api/assistant"
          ? {
              answer: "TEST answer",
              events: [event],
              evidence: [],
              warnings: [],
              suggestedActions: [],
              toolTrace: [],
            }
          : { event },
    }),
  );
  const model = await ask("Cho tôi biết thêm về TEST FIXTURE A");
  assert.equal(model.local, undefined);
  assert.deepEqual(
    assistantRequest("tiep", [model], "vi").history.map((m) => m.content),
    [model.question, "TEST answer"],
  );
  const selected = await ask("cái thứ nhất còn vé không?", [model]);
  assert.equal(selected.local?.selected, event.id);
  assert.deepEqual(
    assistantRequest("tiep", [model, selected], "vi").history.map(
      (m) => m.content,
    ),
    [model.question, "TEST answer"],
  );
});

// Final review: show names and prices are synthetic. The catalog deliberately
// returns out-of-budget offers too, so the client must enforce its own filters.
type Tier = [string, Event["offers"][number]["seatingType"], number];
function show(id: string, ...tiers: Tier[]) {
  const e = fresh(id);
  e.city = "Hưng Yên";
  e.venue = "Ocean Park 2";
  e.offers = tiers.map(([category, seatingType, amount], i) => {
    const key = id + "-" + i;
    e.evidence.push({ ...e.evidence[1], id: key, excerpt: category });
    return {
      ...e.offers[0],
      id: key,
      category,
      seatingType,
      priceMin: amount,
      priceMax: amount,
      evidenceIds: [key],
    };
  });
  return e;
}
const start = "Tìm concert Hưng Yên";
const ids = (out: ChatTurn) => out.response.events.map((e) => e.id);
const standing: Tier = ["Standing", "standing", 300000];
const seated: Tier = ["Seated", "seated", 100000];
const expensive: Tier = ["Standing Plus", "standing", 900000];
test("review: removing free restores the strict ceiling in the request and results", async (t) => {
  const queries = catalog(t, [
    show("free", ["GA", "unknown", 0]),
    show("under", ["VIP", "unknown", 499999]),
    show("edge", ["VIP", "unknown", 500000]),
    show("over", expensive),
  ]);
  const a = await ask(start + " dưới 500k");
  const b = await ask("Miễn phí thôi", [a]);
  const c = await ask("Bỏ lọc miễn phí", [a, b]);
  assert.deepEqual(ids(b), ["free"]);
  assert.deepEqual(ids(c), ["free", "under"]);
  assert.equal(queries.at(-1)?.get("maxBudget"), "499999");
  assert.equal(queries.at(-1)?.has("freeOnly"), false);
  assert.equal(b.local?.turn.maxBudget, 499999);
});
test("review: filter standing in the current list without asking for a number", async (t) => {
  const queries = catalog(t, [
    show("one", seated),
    show("two", standing),
    show("three", standing, seated),
  ]);
  const a = await ask(start);
  const b = await ask("Chỉ lấy vé đứng", [a]);
  assert.deepEqual(ids(b), ["two", "three"]);
  assert.equal(queries.length, 1);
  assert.equal(b.local?.turn.pending, undefined);
  assert.deepEqual(
    b.response.events.flatMap((e) => e.offers.map((o) => o.seatingType)),
    ["standing", "standing"],
  );
});
for (const [on, off] of [
  ["Miễn phí thôi", "Bỏ lọc miễn phí"],
  ["free", "bo loc free"],
  ["0 đồng", "tắt bộ lọc miễn phí"],
  ["mien phi", "bỏ điều kiện miễn phí"],
  ["free only", "remove free filter"],
])
  test(
    "toggle " + on + " then " + off + " preserves the group and scope",
    () => {
      const first = parseTurn(
        "Concert Hưng Yên OCP2 tối mai vé VIP dưới 500k cho 2 người xe lăn",
        now,
      );
      const free = parseTurn(on, now, first);
      assert.equal(free.freeOnly, true);
      const after = parseTurn(off, now, free);
      assert.equal(after.freeOnly, undefined);
      assert.equal(after.maxBudget, 499999);
      assert.equal(requestFor(after).query.maxBudget, 249999);
      for (const key of [
        "city",
        "near",
        "dateFrom",
        "dateTo",
        "evening",
        "people",
        "wheelchair",
        "ticketType",
        "categories",
      ] as const)
        assert.deepEqual(after[key], first[key]);
    },
  );
for (const [update, amount] of [
  ["bỏ giới hạn ngân sách", undefined],
  ["đổi sang vé dưới 200k", 199999],
  ["Thế còn tuần sau?", 499999],
  ["Chỉ lấy vé ngồi", 499999],
  ["Đổi sang Hà Nội", 499999],
  ["chỉ vé có phí", 499999],
  ["Tìm lại từ đầu", undefined],
  ["bỏ lọc miễn phí dưới 600k", 599999],
] as const)
  test("cap through free and " + update, () => {
    const first = parseTurn(start + " dưới 500k", now);
    const free = parseTurn("Miễn phí", now, first);
    const changed = parseTurn(update, now, free);
    assert.equal(changed.maxBudget, amount);
    assert.equal(parseTurn("bỏ lọc miễn phí", now, changed).maxBudget, amount);
  });
test("an explicit ceiling and free-only can be set together", () => {
  const both = parseTurn(start + " dưới 400k miễn phí", now);
  assert.equal(both.maxBudget, 399999);
  assert.equal(both.freeOnly, true);
});
const tiers = () => [
  show("A", seated),
  show("B", standing),
  show("C", ["VIP Gold", "seated", 250000]),
  show("D", ["GA", "unknown", 70000]),
  show("E", ["General Admission", "unknown", 100000]),
];
for (const [q, expected] of [
  ["Chỉ lấy vé ngồi", ["A", "C"]],
  ["chi lay ve dung", ["B"]],
  ["Standing", ["B"]],
  ["Seated", ["A", "C"]],
  ["chỉ vé VIP", ["C"]],
  ["lọc GA", ["D", "E"]],
  ["Only General Admission", ["D", "E"]],
] as const)
  test("filter displayed events only: " + q, async (t) => {
    const events = tiers();
    const queries = catalog(t, events);
    const list = await ask(start + " dưới 500k");
    events.splice(0, events.length, show("external", standing));
    const result = await ask(q, [list]);
    assert.deepEqual(ids(result), expected);
    assert.equal(result.local?.turn.maxBudget, 499999);
    assert.equal(result.local?.turn.city, "Hưng Yên");
    assert.deepEqual(result.response.toolTrace, []);
    assert.equal(queries.length, 1);
  });
test("selecting by position fetches that event, never another cheaper tier", async (t) => {
  catalog(t, [show("A", standing), show("B", seated, expensive)]);
  const list = await ask(start + " dưới 500k");
  const second = await ask("Cái thứ 2 có vé đứng không?", [list]);
  assert.deepEqual(ids(second), []);
  assert.match(second.response.answer, /chưa xác minh/i);
  assert.doesNotMatch(second.response.answer, /Standing Plus|900[.,]?000/);
});
test("a numbered request uses detail, with no claim of live inventory", async (t) => {
  catalog(t, [show("A", seated), show("B", standing, seated)]);
  const list = await ask(start);
  const detail = await ask("Cái thứ 2 có vé đứng không?", [list]);
  assert.deepEqual(ids(detail), ["B"]);
  assert.deepEqual(
    detail.response.events[0].offers.map((o) => o.category),
    ["Standing"],
  );
  assert.deepEqual(
    detail.response.toolTrace.map((x) => x.name),
    ["get_event_details"],
  );
  assert.match(detail.response.answer, /chưa xác minh tồn vé/i);
});
test("a one-result filter stays local and scopes price to the matching tier", async (t) => {
  const queries = catalog(t, [show("A", seated, standing, expensive)]);
  const list = await ask(start + " dưới 500k");
  const result = await ask("Chỉ lấy vé đứng", [list]);
  assert.deepEqual(result.response.toolTrace, []);
  assert.equal(queries.length, 1);
  assert.deepEqual(
    result.response.events[0].offers.map((o) => o.priceMax),
    [300000],
  );
});
test("seat switch and clearing filters use the original candidate list", async (t) => {
  const queries = catalog(t, tiers());
  const a = await ask(start);
  const b = await ask("chỉ lấy vé đứng", [a]);
  const c = await ask("chỉ lấy vé ngồi", [a, b]);
  const d = await ask("mọi hạng vé", [a, b, c]);
  assert.deepEqual(ids(b), ["B"]);
  assert.deepEqual(ids(c), ["A", "C"]);
  assert.deepEqual(ids(d), ids(a));
  assert.equal(queries.length, 1);
});
test("standing with no matches stays empty and permits changing the filter", async (t) => {
  const queries = catalog(t, [
    show("A", seated, expensive),
    show("B", ["GA", "unknown", 0]),
  ]);
  const a = await ask(start + " dưới 500k");
  const b = await ask("Chỉ lấy vé đứng", [a]);
  assert.deepEqual(ids(b), []);
  assert.equal(b.local?.turn.pending, undefined);
  assert.match(b.response.answer, /chưa/i);
  const c = await ask("chỉ lấy vé ngồi", [a, b]);
  assert.deepEqual(ids(c), ["A"]);
  assert.equal(queries.length, 1);
});
test("standing prices respect the group cap and trusted evidence", async (t) => {
  const stale = show("stale", standing);
  stale.offers[0].checkedAt = "2026-01-01T00:00:00Z";
  const unsigned = show("unsigned", standing);
  unsigned.offers[0].evidenceIds = [];
  catalog(t, [
    stale,
    unsigned,
    show("costly", seated, standing),
    show("ok", ["Standing", "standing", 249999]),
  ]);
  const a = await ask(start + " dưới 500k cho 2 người");
  const b = await ask("chỉ lấy vé đứng", [a]);
  assert.deepEqual(ids(b), ["ok"]);
});
test("city change invalidates the ticket pool and reset removes the tier", async (t) => {
  const events = tiers();
  const queries = catalog(t, events);
  const list = await ask(start);
  const b = await ask("Chỉ lấy vé đứng", [list]);
  events.splice(0, events.length, {
    ...show("new", standing),
    city: "Đà Nẵng",
  });
  const c = await ask("Đổi sang Đà Nẵng", [list, b]);
  assert.deepEqual(ids(c), ["new"]);
  assert.equal(queries.at(-1)?.get("city"), "Đà Nẵng");
  const d = await ask("Tìm lại từ đầu", [c]);
  assert.equal(d.local?.turn.ticketType, undefined);
  assert.deepEqual(d.local?.events, []);
});
test("selection indexes the filtered list, not its source", async (t) => {
  catalog(t, [
    show("one", seated),
    show("two", standing),
    show("three", standing),
  ]);
  const a = await ask(start);
  const b = await ask("Chỉ lấy vé đứng", [a]);
  const c = await ask("cái thứ 2 còn vé không?", [b]);
  assert.equal(c.local?.selected, "three");
});
test("clearing an active cap leaves a separately requested free filter in place", () => {
  const capped = parseTurn(start + " dưới 500k", now);
  const free = parseTurn("miễn phí thôi", now, capped);
  const unlimited = parseTurn("bỏ giới hạn ngân sách", now, free);
  assert.equal(unlimited.maxBudget, undefined);
  assert.equal(unlimited.freeOnly, true);
});
test("changing the numeric budget alone keeps free until explicitly removed", () => {
  const free = parseTurn(
    "Miễn phí thôi",
    now,
    parseTurn(start + " dưới 500k", now),
  );
  const changed = parseTurn("ngân sách 300k", now, free);
  assert.equal(changed.freeOnly, true);
  assert.equal(parseTurn("Bỏ lọc miễn phí", now, changed).maxBudget, 300000);
});
test("a numbered seated question uses detail and cannot expose the standing offer", async (t) => {
  catalog(t, [show("A", standing), show("B", standing, seated)]);
  const list = await ask(start);
  const detail = await ask("Cái thứ hai có vé ngồi không?", [list]);
  assert.deepEqual(
    detail.response.events[0].offers.map((o) => o.category),
    ["Seated"],
  );
  assert.equal(detail.response.toolTrace[0].name, "get_event_details");
});
test("free-only cannot borrow a zero price from another seating type", async (t) => {
  catalog(t, [
    show("A", ["Seated", "seated", 0], standing),
    show("B", ["Standing", "standing", 0]),
  ]);
  const list = await ask(start + " miễn phí");
  const filtered = await ask("Chỉ lấy vé đứng", [list]);
  assert.deepEqual(ids(filtered), ["B"]);
});
