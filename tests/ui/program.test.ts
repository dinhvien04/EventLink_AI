import { test } from "node:test";
import assert from "node:assert/strict";
import { periodStart, periodLabel } from "../../src/lib/program.ts";

test("ICT weeks start Monday and may cross the year boundary", () => {
  assert.equal(periodStart("2027-01-03", "week"), "2026-12-28");
  assert.equal(periodStart("2027-01-04", "week"), "2027-01-04");
  assert.match(periodLabel("2026-12-28", "week", "en"), /2026.*2027/);
});
test("monthly grouping keeps years and unknown dates separate", () => {
  assert.equal(periodStart("2028-02-29", "month"), "2028-02-01");
  assert.equal(periodStart("2027-02-28", "day"), "2027-02-28");
  assert.equal(periodStart("unknown", "week"), "unknown");
  assert.equal(periodLabel("unknown", "day", "vi"), "Chưa rõ ngày");
});
