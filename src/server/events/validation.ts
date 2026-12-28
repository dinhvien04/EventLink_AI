import type {
  EventCategory,
  SearchEventsRequest,
  VerifyTicketRequest,
} from "../../contracts/eventlink.ts";
import { isRecord } from "../search/types.ts";
import { canonicalUrl } from "../search/url.ts";
export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}
const cats: EventCategory[] = [
  "education",
  "career",
  "community",
  "culture",
  "exhibition",
  "sports",
  "concert",
  "esports",
  "other",
];
export function object(
  value: unknown,
  allowed: string[],
): Record<string, unknown> {
  if (!isRecord(value) || Object.keys(value).some((k) => !allowed.includes(k)))
    throw new InputError("Invalid or unsupported request fields.");
  return value;
}
export function optionalString(
  value: unknown,
  max: number,
  name: string,
): string | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new InputError(`Invalid ${name}.`);
  return value.trim();
}
function day(value: unknown, name: string): string | undefined {
  const s = optionalString(value, 10, name);
  if (s === undefined) return;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(`${s}T00:00:00Z`)) ||
    new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) !== s
  )
    throw new InputError(`Invalid ${name}; expected YYYY-MM-DD.`);
  return s;
}
export function parseSearch(value: unknown): SearchEventsRequest {
  const v = object(value, [
    "keyword",
    "city",
    "dateFrom",
    "dateTo",
    "categories",
    "maxBudget",
    "freeOnly",
    "locale",
    "accessibilityPreferences",
  ]);
  const keyword = optionalString(v.keyword, 200, "keyword"),
    city = optionalString(v.city, 100, "city"),
    dateFrom = day(v.dateFrom, "dateFrom"),
    dateTo = day(v.dateTo, "dateTo");
  if (dateFrom && dateTo && dateFrom > dateTo)
    throw new InputError("Invalid date range.");
  const locale = v.locale ?? "vi";
  if (locale !== "vi" && locale !== "en")
    throw new InputError("Invalid locale.");
  let categories: EventCategory[] | undefined;
  if (v.categories !== undefined) {
    if (
      !Array.isArray(v.categories) ||
      v.categories.length > 9 ||
      v.categories.some((x) => !cats.includes(x as EventCategory))
    )
      throw new InputError("Invalid categories.");
    categories = [...new Set(v.categories as EventCategory[])];
  }
  const maxBudget = v.maxBudget;
  if (
    maxBudget !== undefined &&
    (typeof maxBudget !== "number" ||
      !Number.isFinite(maxBudget) ||
      maxBudget < 0 ||
      maxBudget > 1e10)
  )
    throw new InputError("Invalid maxBudget.");
  if (v.freeOnly !== undefined && typeof v.freeOnly !== "boolean")
    throw new InputError("Invalid freeOnly.");
  let accessibilityPreferences: string[] | undefined;
  if (v.accessibilityPreferences !== undefined) {
    if (
      !Array.isArray(v.accessibilityPreferences) ||
      v.accessibilityPreferences.length > 5
    )
      throw new InputError("Invalid accessibility preferences.");
    accessibilityPreferences = v.accessibilityPreferences.map((x) => {
      const s = optionalString(x, 100, "accessibility preference");
      if (!s) throw new InputError("Invalid accessibility preference.");
      return s;
    });
  }
  return {
    keyword,
    city,
    dateFrom,
    dateTo,
    locale,
    categories,
    maxBudget: maxBudget as number | undefined,
    freeOnly: v.freeOnly as boolean | undefined,
    accessibilityPreferences,
  };
}
/** B's deterministic public event IDs; reject malformed route segments before DB access. */
export function parseEventId(value: unknown): string {
  if (typeof value !== "string" || !/^event_[a-f0-9]{24}$/.test(value))
    throw new InputError("Invalid event identifier.");
  return value;
}
export function parseVerify(value: unknown): VerifyTicketRequest {
  const v = object(value, ["eventId", "officialUrl", "offerId"]);
  const eventId = optionalString(v.eventId, 80, "eventId"),
    offerId = optionalString(v.offerId, 80, "offerId");
  const url = optionalString(v.officialUrl, 2048, "officialUrl");
  const officialUrl = url ? canonicalUrl(url) : undefined;
  if ((url && !officialUrl) || (!eventId && !officialUrl))
    throw new InputError(
      "Provide an eventId or a valid public HTTP(S) officialUrl.",
    );
  if (
    (eventId && !/^event_[a-f0-9]{24}$/.test(eventId)) ||
    (offerId && !/^offer_[a-f0-9]{24}$/.test(offerId))
  )
    throw new InputError("Invalid event or offer identifier.");
  return { eventId, offerId, officialUrl: officialUrl ?? undefined };
}
export function parseRead(value: unknown): { url: string; query?: string } {
  const v = object(value, ["url", "query"]);
  const url = canonicalUrl(optionalString(v.url, 2048, "url"));
  if (!url) throw new InputError("Invalid public URL.");
  return { url, query: optionalString(v.query, 180, "query") };
}
export function parseOfficial(value: unknown): {
  eventName: string;
  city?: string;
  locale: "vi" | "en";
} {
  const v = object(value, ["eventName", "city", "locale"]);
  const eventName = optionalString(v.eventName, 200, "eventName");
  if (!eventName) throw new InputError("eventName is required.");
  const city = optionalString(v.city, 100, "city");
  const locale = v.locale ?? "vi";
  if (locale !== "vi" && locale !== "en")
    throw new InputError("Invalid locale.");
  return { eventName, city, locale };
}
