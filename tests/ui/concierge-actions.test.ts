import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, now as iso } from "./personalization-fixture.ts";
import { parseTurn } from "../../src/lib/concierge.ts";
import {
  shortlist,
  buildItinerary,
  estimateBudget,
  compareEvents,
  distanceKm,
  checkScheduleConflicts,
} from "../../src/lib/concierge-actions.ts";
const now = Date.parse(iso);
const a = fixture("one"),
  b = fixture("two");
const one = { ...a, endsAt: "2027-01-02T13:00:00Z" };
const two = {
  ...b,
  startsAt: "2027-01-02T14:00:00Z",
  endsAt: "2027-01-02T15:00:00Z",
};
const pick = (items = [one, two], q = "concert") =>
  shortlist(items, parseTurn(q, now), now);
test("missing data gets no substitute", () => assert.equal(pick([]).length, 0));
test("different IDs for two performances of same title", () =>
  assert.equal(pick([one, { ...two, title: one.title }]).length, 2));
test("same ID is not a second option", () =>
  assert.equal(pick([one, one]).length, 1));
test("reject wrong region", () =>
  assert.equal(pick([one], "concert Da Nang").length, 0));
test("omit cancelled program", () =>
  assert.equal(pick([{ ...one, title: "[Đã hủy] concert" }]).length, 0));
test("omit expired event", () =>
  assert.equal(
    pick([
      { ...one, startsAt: "2026-01-01T10:00Z", endsAt: "2026-01-01T11:00Z" },
    ]).length,
    0,
  ));
test("ignore unsafe source", () =>
  assert.equal(
    pick([
      {
        ...one,
        evidence: one.evidence.map((e) => ({ ...e, url: "javascript:bad" })),
      },
    ]).length,
    0,
  ));
test("unconfirmed prices aren't free", () =>
  assert.equal(pick([{ ...one, offers: [] }], "free").length, 0));
test("per-person threshold for two people", () =>
  assert.equal(pick([one], "150k 2 nguoi").length, 0));
test("price outside budget", () => assert.equal(pick([one], "10k").length, 0));
test("confirmed range maximum fits", () =>
  assert.equal(pick([one], "90k").length, 1));
test("only explicit accessible matching details", () =>
  assert.equal(
    pick(
      [{ ...one, accessibility: { ...one.accessibility, status: "unknown" } }],
      "xe lăn",
    ).length,
    0,
  ));
test("compare requires two different entries", () =>
  assert.equal(compareEvents(pick([one])).length, 0));
test("compare no more than five", () =>
  assert.equal(compareEvents([...pick(), ...pick(), ...pick()]).length, 2));
test("travel buffer catches tight connection", () =>
  assert.equal(checkScheduleConflicts(one, two, 61), "buffer"));
test("same minute handoff when buffer is satisfied", () =>
  assert.equal(checkScheduleConflicts(one, two, 60), null));
test("can't invent missing end", () =>
  assert.equal(checkScheduleConflicts(a, two, 0), "unknown"));
test("overlap is different from a short transfer", () =>
  assert.equal(
    checkScheduleConflicts(one, { ...two, startsAt: one.startsAt }, 15),
    "overlap",
  ));
test("do not commute across cities on a guessed buffer", () =>
  assert.equal(
    checkScheduleConflicts(one, { ...two, city: "Huế" }, 45),
    "city",
  ));
test("plan is chronological", () =>
  assert.deepEqual(
    buildItinerary(pick([two, one]), 30).chosen.map((p) => p.event.id),
    ["one", "two"],
  ));
test("whole plan respects group cap", () =>
  assert.equal(buildItinerary(pick(), 30, 170000, 1).chosen.length, 1));
test("unknown ticket isn't zero", () =>
  assert.equal(
    estimateBudget(pick([{ ...one, offers: [] }]), 2, 0, 0).total,
    null,
  ));
test("budget has range upper bound plus estimates", () =>
  assert.equal(estimateBudget(pick(), 2, 10000, 30000).total, 440000));
test("no food estimate is incomplete", () =>
  assert.equal(estimateBudget(pick(), 2, 0, null).total, null));
test("invalid coordinates never yield a distance", () =>
  assert.equal(
    distanceKm(
      { ...one, location: { latitude: 1000, longitude: 0 } } as typeof one,
      two,
      now,
    ),
    null,
  ));
