import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  dateTime,
  difference,
  displayTicketStatus,
  money,
  parseAmount,
  safeUrl,
  totalAmounts,
} from "../../src/lib/format.ts";
import type { Evidence } from "../../src/contracts/eventlink.ts";
test("unknown costs cannot become zero; explicit zero is valid", () => {
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("-1"), null);
  assert.equal(parseAmount("NaN"), null);
  assert.equal(parseAmount("0"), 0);
  assert.deepEqual(totalAmounts([0, 50000, null]), {
    total: null,
    partial: 50000,
    unknownCount: 1,
  });
  assert.deepEqual(totalAmounts([0, 0]), {
    total: 0,
    partial: 0,
    unknownCount: 0,
  });
  assert.equal(difference(null, 1000), null);
  assert.equal(difference(1000, 2000), -1000);
});
test("URLs do not execute unsafe schemes or contain credentials", () => {
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("https://user:secret@example.test"), null);
  assert.equal(
    safeUrl("https://example.test/event"),
    "https://example.test/event",
  );
  assert.equal(safeUrl("/relative"), null);
});
test("formatting handles unknowns and invalid timestamps", () => {
  assert.equal(money(null, "VND", "vi"), "Chưa rõ");
  assert.equal(money(100, null, "en"), "Unknown");
  assert.equal(dateTime("bad", "en"), "Unknown");
  assert.ok(dateTime("2027-01-01T00:00:00Z", "vi").includes("2027"));
});
const fixture: Evidence = {
  id: "fixture",
  url: "https://example.test",
  title: "TEST FIXTURE",
  sourceType: "official_organizer",
  retrievedAt: "2027-01-01T00:00:00Z",
  claim: "TEST FIXTURE",
  excerpt: null,
  limitations: "Fixture only",
};
test("verified badge requires timestamp and authorized linked evidence", () => {
  const checked = "2027-01-01T00:00:00Z";
  assert.equal(
    displayTicketStatus("AVAILABLE_VERIFIED", checked, []),
    "UNKNOWN",
  );
  assert.equal(
    displayTicketStatus("AVAILABLE_VERIFIED", null, [fixture]),
    "UNKNOWN",
  );
  assert.equal(
    displayTicketStatus("AVAILABLE_VERIFIED", checked, [
      { ...fixture, sourceType: "secondary" },
    ]),
    "UNKNOWN",
  );
  assert.equal(
    displayTicketStatus("AVAILABLE_VERIFIED", checked, [fixture], ["other"]),
    "UNKNOWN",
  );
  assert.equal(
    displayTicketStatus("AVAILABLE_VERIFIED", checked, [fixture], ["fixture"]),
    "AVAILABLE_VERIFIED",
  );
  assert.equal(
    displayTicketStatus("ON_SALE_UNVERIFIED", checked, [fixture]),
    "ON_SALE_UNVERIFIED",
  );
});
