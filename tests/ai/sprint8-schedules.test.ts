import { test } from "node:test";
import assert from "node:assert/strict";
import { pricedConcert } from "../../src/server/ai/constraints.ts";
import { createAssistantController } from "../../src/server/ai/controller.ts";
import { catalogEventStatements } from "../../src/server/db/catalog.ts";
import { EventService } from "../../src/server/events/service.ts";
import { eventFixture, T0 } from "../workspace/fixtures.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import { matchesCatalogLocation } from "../../src/lib/catalog-location.ts";
import { RetrievalError } from "../../src/server/search/types.ts";
test("VN city query aliases keep a strict cap and directional province expansion", () => {
  for (const place of [
    "hn",
    "ha noi",
    "Hoi An",
    "Phan Thiet",
    "Gia Lai",
    "TPHCM",
  ]) {
    const result = pricedConcert({
      message: "tim concert o " + place + " duoi 500k",
      history: [],
    });
    assert.equal(result?.maxBudget, 499999, place);
  }
  assert.ok(matchesCatalogLocation("Lâm Đồng", "Phan Thiết", "VN"));
  assert.ok(!matchesCatalogLocation("Phan Thiết", "Lâm Đồng", "VN"));
  assert.ok(!matchesCatalogLocation("Lâm Đồng", "Phan Thiết", "FR"));
  assert.equal(
    pricedConcert({
      message: "concert Hue duoi 500k",
      constraints: { city: "Gia Lai", locale: "vi" },
      history: [],
    }),
    undefined,
  );
});
for (const scenario of [
  "empty",
  "timeout",
  "free",
  "expensive",
  "unknown",
  "expired",
  "match",
  "revoked",
]) {
  test("isolated catalog schedule note / " + scenario, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse(T0) });
    const old = process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED;
    process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED = "1";
    const db = new SqliteWorkspace();
    t.after(() => {
      db.close();
      if (old === undefined)
        delete process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED;
      else process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED = old;
    });
    if (scenario !== "empty") {
      const event = eventFixture({
        price: scenario === "match" ? 499999 : 500000,
      });
      event.category = "concert";
      if (scenario === "expired") event.startsAt = "2026-12-26T23:00:00.000Z";
      if (scenario === "expired") event.endsAt = "2026-12-27T00:00:00.000Z";
      if (scenario !== "expensive" && scenario !== "match") event.offers = [];
      if (scenario !== "revoked")
        event.evidence.push({
          ...event.evidence[0],
          id: "identity",
          claim: "event_identity",
        });
      await db.batch(catalogEventStatements(event, T0));
    }
    let calls = 0;
    const service = new EventService({
      now: () => Date.parse(T0),
      providers: [
        {
          name: "tavily",
          async search() {
            calls++;
            if (scenario === "timeout") throw new RetrievalError("TIMEOUT");
            return [];
          },
        },
        {
          name: "exa",
          async search() {
            assert.fail("unexpected fallback");
          },
        },
      ],
    });
    const post = createAssistantController(
      () => db,
      () => assert.fail("deterministic search must not require model config"),
      service,
    );
    const response = await post(
      new Request("https://fixture.example.org/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message:
            "Tìm concert ở Hà Nội " +
            (scenario === "free" ? "miễn phí" : "dưới 500k"),
          history: [],
        }),
      }),
    );
    const { data } = await response.json();
    assert.equal(response.status, 200);
    assert.equal(calls, scenario === "match" ? 0 : 1);
    assert.equal(data.events.length, scenario === "match" ? 1 : 0);
    const note = ["timeout", "unknown"].includes(scenario);
    assert.equal(data.warnings.includes("UNPRICED_SCHEDULES_ONLY"), note);
    assert.equal(data.answer.includes("Synthetic event-fixture"), note);
    if (note) {
      assert.match(data.answer, /không tính là phù hợp ngân sách/);
      assert.deepEqual(data.persistedEventIds, []);
      assert.deepEqual(
        data.evidence.map((p: { claim: string }) => p.claim),
        ["event_identity"],
      );
    }
    if (scenario === "timeout")
      assert.match(data.answer, /chưa phản hồi|gián đoạn/);
  });
}
