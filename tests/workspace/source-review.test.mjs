import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSourceReview } from "../../scripts/validate-source-review.mjs";

const original = JSON.parse(readFileSync(new URL("../../docs/data/source-review/vietnam-2026-12-29.json", import.meta.url), "utf8"));
const invalid = (name, mutate, pattern) => test(name, () => {
  const manifest = structuredClone(original);
  mutate(manifest);
  assert.throws(() => validateSourceReview(manifest), pattern);
});
test("real-data artifact is manual-only: 11 detail candidates, 15 quarantined leads, 30 URLs", () => {
  assert.deepEqual(validateSourceReview(original), {
    sources: 30, detailCandidates: 11, holds: 15,
    regions: ["central","highlands","mekong","north","south"],
    enabledSources: 0, verifiedLiveAvailability: 0, approvedSources: 0,
  });
});
test("midnight and distinct shows are not flattened", () => {
  const hue = original.candidates.find((row) => row.id === "hue-countdown-20261231");
  assert.equal(hue.schedule.startsAt, "2026-12-31T13:30:00.000Z");
  assert.equal(hue.schedule.endsAt, "2026-12-31T17:30:00.000Z");
  assert.equal(hue.ticket.kind, "NOT_CONFIRMED");
  const fly = original.candidates.find((row) => row.id === "flyhigh-20261231");
  assert.equal(fly.schedule.timeKind, "ADMISSION_START");
  assert.deepEqual(fly.ticket.advertisedPriceVnd, {min: 0, max: 0});
  const quoc = original.candidates.filter((row) => row.id.startsWith("quoc-thien-"));
  assert.equal(quoc.length, 2);
  assert.notEqual(quoc[0].schedule.startsAt, quoc[1].schedule.startsAt);
  assert.notEqual(quoc[0].venue, quoc[1].venue);
});
test("review envelope cannot be mistaken for the runtime import contract", () => {
  assert.equal(original.version, undefined);
  assert.equal(original.items, undefined);
  assert.equal(original.reviewRef, undefined);
  assert.equal(original.sources.every((source) => source.permissionRef === null), true);
  assert.equal(original.candidates.every((row) => !Object.hasOwn(row, "event") && !Object.hasOwn(row, "observedAt")), true);
});
invalid("production import cannot be enabled", (m) => { m.productionImportAllowed = true; }, /manual-only/);
invalid("crawler cannot be enabled", (m) => { m.crawlerAllowed = true; }, /manual-only/);
invalid("source cannot claim permission or enablement", (m) => { m.sources[0].enabled = 1; }, /disabled/);
invalid("forged permission reference is rejected", (m) => { m.sources[0].permissionRef = "not-a-real-grant"; }, /disabled/);
invalid("runtime import approval cannot be injected", (m) => { m.reviewRef = "https://github.com/example/repo/commit/0000000000000000000000000000000000000000"; }, /unexpected\/missing key/);
invalid("duplicate source ID is rejected", (m) => { m.sources[1].id = m.sources[0].id; }, /duplicate ID/);
invalid("duplicate source URL is rejected", (m) => { m.sources[1].url = m.sources[0].url; }, /duplicate/);
invalid("HTTP, credential URLs and local hosts fail closed", (m) => { m.sources[0].url = "http://localhost/a"; }, /public-looking/);
invalid("embedded credentials fail closed", (m) => { m.sources[0].url = "https://user:pass@hoguomopera.vn/event"; }, /public-looking/);
invalid("tracking query fails closed", (m) => { m.sources[0].url += "?utm_source=chatgpt.com"; }, /tracking/);
invalid("listing cannot be promoted to event detail", (m) => { m.sources[0].pageKind = "DISCOVERY_LISTING"; }, /event detail source/);
invalid("secondary source cannot become a detail candidate", (m) => { m.sources[0].roleCandidate = "SECONDARY"; }, /event detail source/);
invalid("source ID cannot be unrecognized", (m) => { m.candidates[0].sourceId = "missing"; }, /event detail source/);
invalid("hold source cannot be reused to bypass quarantine", (m) => { m.holds[0].sourceIds.push(m.candidates[0].sourceId); }, /candidate source/);
invalid("timezone mismatch rejected", (m) => { m.candidates[0].schedule.startsAt = "2027-01-17T20:00:00.000Z"; }, /ICT\/UTC mismatch/);
invalid("calendar rollover rejected", (m) => { m.candidates[0].schedule.localDate = "2027-02-30"; }, /calendar/);
invalid("reverse interval rejected", (m) => { m.candidates[0].schedule.endsAt = "2027-01-17T12:00:00.000Z"; }, /interval/);
invalid("availability cannot be fabricated", (m) => { m.candidates[0].ticket.availability = "AVAILABLE"; }, /live availability/);
invalid("sale-start cannot be fabricated", (m) => { m.candidates[0].ticket.onSaleAt = "2026-12-18T03:00:00.000Z"; }, /sale-start/);
invalid("unsupported free admission rejected", (m) => { const t=m.candidates[0].ticket; t.kind="FREE_ADMISSION_PUBLISHED";t.advertisedPriceVnd={min:0,max:1}; }, /price\/admission mismatch/);
invalid("non-integer VND rejected", (m) => { m.candidates[1].ticket.advertisedPriceVnd.min = 100.5; }, /VND interval/);
invalid("ticket evidence required", (m) => { m.candidates[1].evidence = m.candidates[1].evidence.filter((e) => e.claim !== "ticket_channel"); }, /ticket proof/);
invalid("identity evidence required", (m) => { m.candidates[0].evidence.shift(); }, /identity\/schedule\/venue/);
invalid("hold must remain quarantined", (m) => { m.holds[0].decision = "APPROVED"; }, /quarantined/);
invalid("duplicate review identifiers rejected", (m) => { m.holds[0].id = m.candidates[0].id; }, /review IDs/);
