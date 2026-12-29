import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAssistant, runAssistant } from "../../src/server/ai/assistant.ts";
import { searchArgs, shortcut } from "../../src/server/ai/constraints.ts";
import { createWorkersAi } from "../../src/server/ai/workers-ai.ts";
import { eventFixture } from "../workspace/fixtures.ts";

const call = {
  type: "function" as const, id: "c1",
  function: { name: "search_concert_catalog", arguments: JSON.stringify({
    city: "Hà Nước", keyword: "null", from: "2026-12-31", to: "2026-12-31",
  }) },
};
const input = (message: string) => parseAssistant({ message, history: [] });

test("ordinary concert searches keep the requested city and Vietnam day despite provider substitutions", async () => {
  for (const message of ["Tìm concert ở Hà Nội ngày 31/12/2026", "Find concerts in Hanoi on 2026-12-31", "Đêm nhạc tại Hà Nội 31/12/2026?"]) {
    const event = { ...eventFixture(), category: "concert", city: "Hà Nội", startsAt: "2026-12-31T16:59:59Z" };
    let actual, calls = 0;
    const result = await runAssistant(input(message), {
      definitions: ["search_concert_catalog", "search_events"].map(name => ({ function: { name } })),
      async execute(name, args) {
        actual = { name, args };
        return { events: [event, { ...event, id: "other", city: "Huế" },
          { ...event, id: "late", startsAt: "2026-12-31T17:00:00Z" }] };
      },
    }, async () => { calls++; return { calls: [call] }; }, async () => {}, new AbortController().signal);
    assert.deepEqual(actual, { name: "search_events", args: { city: message.includes("Hanoi") ? "Hanoi" : "Hà Nội",
      categories: ["concert"], dateFrom: "2026-12-31", dateTo: "2026-12-31", locale: "vi" } });
    assert.deepEqual(result.events.map(e => e.id), [event.id]);
    assert.equal(calls, 1);
  }
});
test("concert shortcuts preserve artist, accessibility, price and location qualifications", () => {
  for (const text of ["Concert Lost In Hanoi", "Tìm concert miễn phí ở Hà Nội", "concert ở Hà Nội vé đứng",
    "concerts in Hanoi under 100k", "concert ở Hà Nội và Huế", "concert Hà Nội 31/02/2027"]) {
    assert.equal(shortcut(input(text)), undefined);
  }
  assert.equal(shortcut(input("Tìm concert tại Đà Nẵng"))?.city, "Đà Nẵng");
});
test("only AI optional parameters accept null placeholders and serialized typed filters", () => {
  const raw = JSON.stringify({ city: "Hanoi", keyword: "null", dateTo: null, categories: '["concert"]', maxBudget: "100000", freeOnly: "false" });
  assert.deepEqual(searchArgs("search_events", raw, input("shows")).args,
    { city: "Hanoi", categories: ["concert"], maxBudget: 100000, freeOnly: false, locale: "vi" });
  assert.throws(() => parseAssistant({message:"x",history:[],constraints:{freeOnly:"false"}}));
  assert.throws(() => searchArgs("search_events", '{"categories":"[123]"}', input("shows")));
  assert.throws(() => searchArgs("search_concert_catalog", '{"bogus":null}', input("shows")));
});
test("Workers AI receives string content and retains tool call linkage on follow-up", async () => {
  let sent;
  const model = createWorkersAi({ account: "0".repeat(32), token: "fixture", model: "@cf/test/model" }, async (_, init) => {
    sent = JSON.parse(String(init?.body)).messages;
    return Response.json({choices:[{message:{role:"assistant",content:"done"}}]});
  });
  await model([{ role:"assistant",content:null,tool_calls:[call] }, { role:"tool",tool_call_id:"c1",content:"{}" }], [], new AbortController().signal);
  assert.deepEqual(sent, [{ role:"assistant",content:"",tool_calls:[call] }, { role:"tool",tool_call_id:"c1",content:"{}" }]);
});
