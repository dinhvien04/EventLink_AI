import type { AssistantRequest, Event, SearchEventsRequest, TicketOffer } from "../../contracts/eventlink.ts";
import { normalizeIdentity } from "../events/extraction.ts";
import { matchesSearch } from "../events/service.ts";
import { object, parseSearch } from "../events/validation.ts";

export function definedFields(input: object) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}

const day = 86_400_000;
const ict = 7 * 3_600_000;
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// The current UI sends the prompt text without structured filters. Recognize
// only the two known bilingual shortcuts, never guess a budget from arbitrary digits.
export function shortcut(input: AssistantRequest, now = Date.now()): SearchEventsRequest | undefined {
  const text = normalizeIdentity(input.message);
  const locale = input.locale ?? "vi";
  if (text === "tim workshop cong nghe mien phi tai ha noi trong tuan toi" ||
      text === "find free technology workshops in hanoi next week") {
    const today = new Date(now + ict);
    const monday = today.getTime() + (7 - (today.getUTCDay() + 6) % 7) * day;
    return { locale, keyword: locale === "vi" ? "workshop công nghệ" : "technology workshop", city: "Hà Nội", freeOnly: true, categories: ["education"],
      dateFrom: date(monday), dateTo: date(monday + 6 * day) };
  }
  if (text === "tim hoi cho viec lam o ha noi tong ngan sach gom di lai khong qua 100 000 dong" ||
      text === "find career fairs in hanoi with a total budget including transport under vnd 100 000") {
    return { locale, city: "Hà Nội", categories: ["career"], keyword: locale === "vi" ? "hội chợ việc làm" : "career fair",
      maxBudget: locale === "vi" ? 100000 : 99999 };
  }
}

export function searchArgs(name: string, raw: string, input: AssistantRequest) {
  const catalog = name === "search_concert_catalog";
  const args = JSON.parse(raw);
  const source = catalog ? object(args, ["city", "keyword", "from", "to"]) : args;
  const fields = catalog ? { city: source.city, keyword: source.keyword, dateFrom: source.from, dateTo: source.to } : source;
  // parseSearch returns keys with undefined values. Only explicit user fields
  // replace model suggestions. Revalidate the combined dates and field types.
  const filters = parseSearch(fields);
  const query = parseSearch({ ...filters, ...definedFields(input.constraints ?? {}), locale: input.locale ?? "vi" });
  const { keyword, city, dateFrom: from, dateTo: to } = query;
  const supported = catalog ? { keyword, city, from, to } : query;
  return { query, args: definedFields(supported) };
}

function withinBudget(event: Event, offer: TicketOffer, cap: number) {
  const { priceMin: min, priceMax: max } = offer;
  if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max) ||
      min < 0 || max < min || max > cap || (max !== 0 && offer.currency !== "VND")) return false;
  return event.evidence.some(e => offer.evidenceIds.includes(e.id) &&
    (e.sourceType === "official_organizer" || e.sourceType === "authorized_seller") &&
    (e.claim === "ticket_offer" || (max === 0 && e.claim === "free_admission")));
}

export function matchingEvent(event: Event, query: SearchEventsRequest): Event | undefined {
  // Reuse the gateway's city aliases, country and category semantics. Use
  // Vietnam civil time regardless of server timezone, including both endpoints.
  let localDate: string | null = null;
  if (query.dateFrom || query.dateTo) {
    if (!event.startsAt || !/(Z|[+-]\d\d:\d\d)$/.test(event.startsAt)) return;
    const instant = Date.parse(event.startsAt);
    if (!Number.isFinite(instant)) return;
    localDate = date(instant + ict);
  }
  if (!matchesSearch({ event, localDate, sourceUrl: event.officialUrl ?? "", warnings: [] }, query)) return;
  if (query.accessibilityPreferences?.length && (event.accessibility.status !== "verified" ||
      !query.accessibilityPreferences.every(p => normalizeIdentity(event.accessibility.details ?? "").includes(normalizeIdentity(p))))) return;
  const cap = query.freeOnly ? 0 : query.maxBudget;
  if (cap === undefined) return event;
  const offers = event.offers.filter(o => withinBudget(event, o, cap));
  if (!offers.length) return;
  const keep = new Set(offers.flatMap(o => o.evidenceIds));
  const excluded = new Set(event.offers.flatMap(o => o.evidenceIds));
  return { ...event, offers, evidence: event.evidence.filter(e => keep.has(e.id) || !excluded.has(e.id)) };
}
