import type {
  EventCategory,
  Locale,
  SearchEventsRequest,
} from "../contracts/eventlink.ts";
import { vietnamDayStart } from "./event-lifecycle.ts";
import { isRecord } from "./api.ts";

export const categories: EventCategory[] = [
  "concert",
  "culture",
  "exhibition",
  "sports",
  "education",
  "community",
  "career",
  "esports",
  "other",
];
export const times = [
  "any",
  "today",
  "weekend",
  "week",
  "month",
  "evening",
] as const;
export const admissions = ["any", "free", "paid"] as const;
export const accessOptions = ["any", "verified", "wheelchair"] as const;
export type Preferences = {
  city: string;
  categories: EventCategory[];
  time: (typeof times)[number];
  budget: string;
  admission: (typeof admissions)[number];
  access: (typeof accessOptions)[number];
};
export const defaults: Preferences = {
  city: "",
  categories: [],
  time: "any",
  budget: "",
  admission: "any",
  access: "any",
};

const storageKey = "eventlink.personalization.v1";
export function readPreferences(): Preferences | null {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(storageKey) ?? "null",
    );
    if (
      !isRecord(value) ||
      Object.keys(value).some((k) => !Object.hasOwn(defaults, k)) ||
      typeof value.city !== "string" ||
      value.city.length > 100 ||
      typeof value.budget !== "string" ||
      !/^\d{0,10}$/.test(value.budget) ||
      Number(value.budget) > 1e9 ||
      !Array.isArray(value.categories) ||
      value.categories.length > categories.length ||
      !value.categories.every((c) => categories.includes(c)) ||
      !times.some((t) => t === value.time) ||
      !admissions.some((a) => a === value.admission) ||
      !accessOptions.some((a) => a === value.access)
    )
      return null;
    return value as Preferences;
  } catch {
    return null;
  }
}

export function storePreferences(value: Preferences | null): boolean {
  try {
    if (value === null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(value));
    return (
      localStorage.getItem(storageKey) ===
      (value === null ? null : JSON.stringify(value))
    );
  } catch {
    return false;
  }
}

export function vietnamDate(instant: number) {
  return new Date(instant + 7 * 3600000).toISOString().slice(0, 10);
}

// Relative selections are recomputed on each submission, never saved as yesterday's dates.
export function constraints(
  p: Preferences,
  locale: Locale,
  now: number,
): SearchEventsRequest {
  const today = vietnamDayStart(now);
  const day = 86400000;
  const weekday = new Date(today + 7 * 3600000).getUTCDay();
  const saturday = weekday === 0 ? 0 : 6 - weekday;
  const range = {
    any: [0],
    today: [0, 0],
    weekend: [saturday, weekday === 0 ? 0 : saturday + 1],
    week: [0, 6],
    month: [0, 29],
    evening: [0, 29],
  }[p.time];
  return {
    locale,
    dateFrom: vietnamDate(today + range[0] * day),
    ...(range.length > 1 && { dateTo: vietnamDate(today + range[1] * day) }),
    ...(p.city.trim() && { city: p.city.trim() }),
    ...(p.categories.length && { categories: p.categories }),
    ...(p.budget && { maxBudget: Number(p.budget) }),
    ...(p.admission === "free" && { freeOnly: true }),
  };
}
