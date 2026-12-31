import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";
import { foldCatalog } from "../../src/lib/catalog-location.ts";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const review = read("docs/data/sprint6/hold.json");
const input = read(review.input);
const ready = read("docs/data/sprint6/ready-import.json");
const ict = (iso: string) => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10);
const historical = new Set<string>();
const key = (name: string, day: string) => foldCatalog(name) + "|" + day;
for (const path of globSync("docs/data/research/nationwide-research*/**/events.json"))
  for (const e of read(path).events) historical.add(key(e.title, e.localStartDate));
for (const path of globSync("docs/data/research/nationwide-research*/**/catalog-batch-*.json"))
  for (const { event: e } of read(path).items)
    if (e.startsAt) historical.add(key(e.title, ict(e.startsAt)));

test("Sprint 6: each original HOLD has exactly one decision and reviewed source", () => {
  assert.equal(review.rows.length, 124);
  assert.equal(review.automationAllowed, false);
  assert.equal(review.rights, "HOLD_PERMISSION");
  const remaining = new Set<string>();
  const counts: Record<string, number> = {};
  const fixtures = new Set<string>();
  for (const e of input.events) {
    assert.ok(e.holdReason && e.status === "HOLD" && !remaining.has(e.candidateId));
    remaining.add(e.candidateId);
    counts[e.category] = (counts[e.category] ?? 0) + 1;
    assert.ok(!historical.has(key(e.title, e.localStartDate)));
  }
  assert.deepEqual(counts, { sports: 112, exhibition: 10, culture: 2 });
  let corrected = 0;
  for (const row of review.rows) {
    assert.ok(remaining.delete(row.candidateId));
    const e = input.events.find((x: {candidateId: string}) => x.candidateId === row.candidateId);
    assert.deepEqual(e.sourceIds, [row.sourceId]);
    const source = input.sources.find((x: {sourceId: string}) => x.sourceId === row.sourceId);
    assert.equal(source.permissionStatus, "HOLD_PERMISSION");
    assert.equal(source.automationAllowed, false);
    if (e.category === "sports") {
      const mt = Number(e.notes.split("trận ")[1]);
      const v1 = row.sourceId === "s5-vpf1";
      assert.ok(mt >= 92 && mt <= 147);
      assert.equal(row.evidence, "PDF p." + ((v1 ? 1 : 3) + Number(mt >= 120)) + " MT " + mt);
      fixtures.add(row.sourceId + ":" + mt);
      assert.equal(row.issue, v1 && mt === 133 ? "CONDITIONAL_ACL" : undefined);
    }
    if (e.category === "culture") assert.equal(row.issue, "TENTATIVE_NO_CONFIRMED_START");
    if (row.proposedTitle) {
      assert.equal(row.sourceId, "s5-vpf2");
      assert.ok(row.proposedTitle.includes("Xuân Thiện Phú Thọ"));
      assert.ok(!historical.has(key(row.proposedTitle, e.localStartDate)));
      corrected++;
    }
    assert.equal(row.status, row.issue ? "HOLD_UNVERIFIED" : "HOLD_SOURCE_RIGHTS");
  }
  assert.equal(corrected, 8);
  assert.equal(fixtures.size, 112);
  assert.equal(remaining.size, 0);
  // A zero-row release queue must not be passed to importReviewedCatalog.
  assert.deepEqual(ready, { version: 1, items: [] });
});

test("concert leads stay separate from reviewed releases and preserve individual performances", () => {
  const data = read("docs/data/sprint6/concerts.json");
  assert.equal(data.permissionStatus, "HOLD_PERMISSION");
  assert.equal(data.automationAllowed, false);
  assert.equal(data.displayAllowed, false);
  assert.ok(Number.isFinite(Date.parse(data.reviewedAt)));
  const ids = new Set<string>();
  const slots = new Set<string>();
  const counts: Record<string, number> = {};
  for (const e of input.events) historical.add(key(e.title, e.localStartDate));
  for (const e of data.records) {
    assert.ok(e.candidateId && !ids.has(e.candidateId));
    ids.add(e.candidateId);
    assert.equal(e.category, "concert");
    assert.equal(e.timezone, "Asia/Ho_Chi_Minh");
    assert.ok(e.city && e.venue && e.title && e.notes && e.sourceType);
    for (const link of [e.sourceUrl, ...e.alsoChecked]) {
      const url = new URL(link);
      assert.equal(url.protocol, "https:");
      assert.ok(!url.username && !url.password);
    }
    assert.ok(e.localStartDate >= "2027-01-01" && e.localStartDate <= "2027-06-30");
    assert.equal(e.startsAt === null, e.reviewStatus === "HOLD_MISSING_DATE");
    if (e.startsAt) assert.equal(ict(e.startsAt), e.localStartDate);
    if (e.endsAt) assert.ok(e.startsAt && Date.parse(e.endsAt) > Date.parse(e.startsAt));
    assert.deepEqual([e.priceMin, e.priceMax, e.ticketStatus, e.freeAdmission], [null, null, "UNKNOWN", null]);
    assert.ok(!historical.has(key(e.title, e.localStartDate)), e.candidateId);
    const slot = [foldCatalog(e.title), foldCatalog(e.venue), e.startsAt ?? e.localStartDate].join("|");
    assert.ok(!slots.has(slot));
    slots.add(slot);
    counts[e.reviewStatus] = (counts[e.reviewStatus] ?? 0) + 1;
  }
  assert.deepEqual(counts, {HOLD_SOURCE_RIGHTS: 11, HOLD_MISSING_DATE: 2, HOLD_UNVERIFIED: 29});
});
