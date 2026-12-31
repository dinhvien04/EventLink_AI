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
for (const path of globSync("docs/nationwide-research*/**/events.json"))
  for (const e of read(path).events) historical.add(key(e.title, e.localStartDate));
for (const path of globSync("docs/nationwide-research*/**/catalog-batch-*.json"))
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
