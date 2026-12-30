import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTurn } from "../../src/lib/concierge.ts";
const now = Date.parse("2026-12-31T16:40:00Z");
const first = parseTurn("Cuối tuần này Hà Nội có concert nào?", now);
for (const [q, key, expected] of [
  ["concert hn", "city", "Hà Nội"],
  ["nhạc ở TPHCM", "city", "Hồ Chí Minh"],
  ["in Saigon", "city", "Hồ Chí Minh"],
  ["da nang tomorrow", "dateFrom", "2027-01-01"],
  ["tối nay", "dateTo", "2026-12-31"],
  ["hôm nay", "dateFrom", "2026-12-31"],
  ["this weekend", "dateFrom", "2027-01-02"],
  ["cuoi tuan nay", "dateTo", "2027-01-03"],
  ["next weekend", "dateFrom", "2027-01-09"],
  ["tuần tới", "dateTo", "2027-01-10"],
  ["next month", "dateTo", "2027-01-31"],
  ["công nghệ tháng tới", "keyword", "công nghệ"],
  ["tao có 500k", "maxBudget", 500000],
  ["duoi 100.000 dong", "maxBudget", 99999],
  ["VND 250,000", "maxBudget", 250000],
  ["1,5 triệu", "maxBudget", 1500000],
  ["Có cái nào miễn phí không?", "freeOnly", true],
  ["free events", "freeOnly", true],
  ["cái thứ hai diễn ở đâu", "index", 1],
  ["the third one", "index", 2],
  ["mấy ngày nữa", "intent", "countdown"],
  ["đứng quẩy", "intent", "standing"],
  ["so sánh 2 sự kiện", "intent", "compare"],
  ["lập kế hoạch đi chơi cho hai người", "people", 2],
  ["plan for 3 people", "people", 3],
  ["tìm gần Mỹ Đình hơn", "near", "my dinh"],
  ["xóa tất cả theo dõi", "intent", "blocked"],
  ["buy tickets", "intent", "blocked"],
] as const)
  test("understand " + q, () =>
    assert.equal(Reflect.get(parseTurn(q, now), key), expected),
  );
test("follow-up keeps region, date and category", () => {
  const r = parseTurn("miễn phí", now, first);
  assert.deepEqual(
    [r.city, r.dateFrom, r.categories, r.freeOnly],
    ["Hà Nội", "2027-01-02", ["concert"], true],
  );
});
test("change location and intent", () => {
  const r = parseTurn("đổi sang thể thao tại Đà Nẵng", now, first);
  assert.deepEqual([r.city, r.categories], ["Đà Nẵng", ["sports"]]);
});
test("drop free-only when opting into paid", () =>
  assert.equal(
    parseTurn("có phí", now, parseTurn("miễn phí", now)).freeOnly,
    false,
  ));
test("date reset across ICT midnight", () =>
  assert.equal(parseTurn("today", now + 1200000).dateFrom, "2027-01-01"));
test("remove money filter explicitly", () =>
  assert.equal(
    parseTurn("bỏ giới hạn giá", now, parseTurn("200k", now)).maxBudget,
    undefined,
  ));

test("follow up is conversation, not consent", () =>
  assert.equal(parseTurn("follow up", now).intent, "model"));
test("follow a show is never an implicit write", () =>
  assert.equal(parseTurn("follow this show", now).intent, "blocked"));
test("reject negative budgets instead of making them positive", () =>
  assert.equal(parseTurn("ngân sách -500k", now).intent, "clarify"));
test("a new price replaces the previous free-only request", () =>
  assert.equal(
    parseTurn("đổi sang vé dưới 100k", now, parseTurn("miễn phí", now))
      .freeOnly,
    false,
  ));
test("access follow-up never requests the model", () =>
  assert.equal(parseTurn("có hỗ trợ xe lăn không", now).intent, "search"));
