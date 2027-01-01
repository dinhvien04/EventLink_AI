import { oceanPark } from "./concierge-slots.ts";
import type {
  Event,
  Evidence,
  SearchEventsRequest,
} from "../contracts/eventlink.ts";
import { isRecord } from "./api.ts";
import { normalizeWords, type Conversation } from "./concierge.ts";
import { defaults, vietnamDate, type Preferences } from "./preferences.ts";
import { selectPicks, type PickResult } from "./recommendations.ts";
import { safeUrl } from "./format.ts";

export function requestFor(turn: Conversation) {
  const {
    city,
    categories,
    keyword,
    dateFrom,
    dateTo,
    freeOnly,
    people,
    maxBudget,
  } = turn;
  const query: SearchEventsRequest = {
    locale: turn.locale,
    city,
    categories,
    keyword:
      turn.eventName ??
      oceanPark(turn.near ?? "") ??
      turn.artist ??
      keyword ??
      turn.near,
    dateFrom,
    dateTo,
    freeOnly,
    maxBudget:
      maxBudget === undefined ? undefined : Math.floor(maxBudget / people),
  };
  const prefs: Preferences = {
    ...defaults,
    city: city ?? "",
    budget: query.maxBudget?.toString() ?? "",
    categories: categories ?? [],
    time: turn.evening ? "evening" : "any",
    admission: freeOnly ? "free" : turn.paidOnly ? "paid" : "any",
    access: turn.wheelchair ? "wheelchair" : "any",
  };
  return { prefs, query };
}
export function shortlist(
  events: Event[],
  turn: Conversation,
  now: number,
  reports?: ReadonlyMap<string, string>,
) {
  const { prefs, query } = requestFor(turn);
  function supportsSchedule(event: Event, proof: Evidence) {
    if (
      proof.claim !== "event_identity" ||
      !proof.url.startsWith("https://") ||
      !safeUrl(proof.url)
    )
      return false;
    if (event.officialUrl !== null)
      return (
        proof.url === event.officialUrl &&
        ["authorized_seller", "official_organizer", "secondary"].includes(
          proof.sourceType,
        )
      );
    // A persisted news report supports schedule display only, never ticket actions.
    return (
      ["search", "detail", "countdown"].includes(turn.intent) &&
      reports?.get(event.id) === proof.url &&
      proof.sourceType === "secondary" &&
      !event.offers.length &&
      event.accessibility.status === "unknown"
    );
  }
  return selectPicks(
    events
      .filter(
        (e) =>
          (turn.intent !== "plan" ||
            (e.startsAt && Date.parse(e.startsAt) > now)) &&
          e.evidence.some((proof) => supportsSchedule(e, proof)),
      )
      .filter(
        (e) =>
          (!turn.artist || normalizeWords(e.title).includes(turn.artist)) &&
          (!turn.eventName ||
            normalizeWords(e.title).includes(turn.eventName)) &&
          (!turn.near ||
            (oceanPark(turn.near)
              ? oceanPark(normalizeWords(e.venue ?? "")) ===
                oceanPark(turn.near)
              : normalizeWords([e.venue, e.city].join(" ")).includes(
                  turn.near,
                ))),
      )
      .map((event) => {
        const type = turn.ticketType;
        if (!type || turn.intent === "standing") return event;
        const offers = event.offers.filter((o) =>
          type === "vip" || type === "ga"
            ? (" " + normalizeWords(o.category) + " ").includes(
                " " + type + " ",
              )
            : o.seatingType === type,
        );
        return { ...event, offers };
      })
      .map((event) => ({ event, persisted: false, origin: "catalog" })),
    prefs,
    query,
    now,
    turn.intent === "compare",
  ).filter(
    (p) =>
      supportsSchedule(p.event, p.source) &&
      (!turn.ticketType || turn.intent === "standing" || p.offer),
  );
}
export function compareEvents(picks: PickResult[], count = 5) {
  const unique = [...new Map(picks.map((p) => [p.event.id, p])).values()].slice(
    0,
    Math.min(5, count),
  );
  return unique.length < 2 ? [] : unique;
}
function coordinates(e: Event, now: number) {
  const p = "location" in e ? e.location : null;
  if (
    !isRecord(p) ||
    !safeUrl(p.sourceUrl)?.startsWith("https://") ||
    typeof p.verifiedAt !== "string" ||
    !(Date.parse(p.verifiedAt) <= now)
  )
    return null;
  const { latitude: a, longitude: b } = p;
  if (
    typeof a !== "number" ||
    typeof b !== "number" ||
    !Number.isFinite(a) ||
    !Number.isFinite(b) ||
    Math.abs(a) > 90 ||
    Math.abs(b) > 180
  )
    return null;
  return [(a * Math.PI) / 180, (b * Math.PI) / 180];
}
export function distanceKm(first: Event, second: Event, now: number) {
  const a = coordinates(first, now),
    b = coordinates(second, now);
  if (!a || !b) return null;
  const h =
    Math.sin((a[0] - b[0]) / 2) ** 2 +
    Math.cos(a[0]) * Math.cos(b[0]) * Math.sin((a[1] - b[1]) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function checkScheduleConflicts(a: Event, b: Event, buffer: number) {
  if (!a.endsAt || !b.startsAt) return "unknown";
  const gap = (Date.parse(b.startsAt) - Date.parse(a.endsAt)) / 60000;
  if (!Number.isFinite(gap)) return "unknown";
  if (gap < 0) return "overlap";
  if (!a.city || !b.city || normalizeWords(a.city) !== normalizeWords(b.city))
    return "city";
  return gap < buffer ? "buffer" : null;
}
export function estimateBudget(
  picks: PickResult[],
  people: number,
  travel: number | null,
  food: number | null,
) {
  const prices = picks.map((p) =>
    p.offer?.currency === "VND" ? p.offer.priceMax : null,
  );
  const tickets =
    prices.length && prices.every((v) => v !== null)
      ? prices.reduce((a, b) => a + b, 0) * people
      : null;
  const extras =
    travel === null || food === null ? null : (travel + food) * people;
  return {
    tickets,
    extras,
    total: tickets === null || extras === null ? null : tickets + extras,
  };
}
export function buildItinerary(
  picks: PickResult[],
  buffer: number,
  cap?: number,
  people = 1,
  weekend = false,
) {
  const chosen: PickResult[] = [];
  const skipped: {
    pick: PickResult;
    reason: "overlap" | "unknown" | "city" | "buffer" | "budget" | "date";
  }[] = [];
  const civil = (p: PickResult) => vietnamDate(Date.parse(p.event.startsAt!));
  for (const pick of picks
    .slice()
    .sort(
      (a, b) => Date.parse(a.event.startsAt!) - Date.parse(b.event.startsAt!),
    )) {
    const last = chosen.at(-1);
    const conflict =
      last && checkScheduleConflicts(last.event, pick.event, buffer);
    const tickets = estimateBudget([...chosen, pick], people, 0, 0).tickets;
    if (last && !weekend && civil(chosen[0]) !== civil(pick))
      skipped.push({ pick, reason: "date" });
    else if (conflict) skipped.push({ pick, reason: conflict });
    else if (cap !== undefined && (tickets === null || tickets > cap))
      skipped.push({ pick, reason: "budget" });
    else chosen.push(pick);
  }
  return { chosen, skipped };
}
