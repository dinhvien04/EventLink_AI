import { test } from "node:test";
import { strict as assert } from "node:assert";
import { API_PATHS, TICKET_STATUSES } from "../../src/contracts/eventlink.ts";
test("shared paths are stable, distinct and same-origin", () => {
  const paths = Object.values(API_PATHS);
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(paths.every((path) => path.startsWith("/api/")));
});
test("ticket inventory vocabulary matches the handoff", () => {
  assert.deepEqual(TICKET_STATUSES, [
    "AVAILABLE_VERIFIED",
    "ON_SALE_UNVERIFIED",
    "UPCOMING_RELEASE",
    "SOLD_OUT",
    "CLOSED_OR_ENDED",
    "UNKNOWN",
  ]);
});
