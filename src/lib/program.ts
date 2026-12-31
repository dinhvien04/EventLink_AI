import type { Locale } from "../contracts/eventlink.ts";
export type Period = "day" | "week" | "month";
// Inputs are already civil dates from vietnamDay. UTC arithmetic avoids the browser's time zone.
export function periodStart(day: string, period: Period) {
  if (day === "unknown" || period === "day") return day;
  if (period === "month") return day.slice(0, 7) + "-01";
  const date = new Date(day + "T00:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
export function periodLabel(day: string, period: Period, locale: Locale) {
  if (day === "unknown")
    return locale === "vi" ? "Chưa rõ ngày" : "Unknown dates";
  const start = new Date(day + "T00:00Z");
  const fmt = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    timeZone: "UTC",
    ...(period === "month"
      ? { month: "long", year: "numeric" }
      : { dateStyle: period === "week" ? "medium" : "full" }),
  });
  if (period !== "week") return fmt.format(start);
  return (
    fmt.format(start) + " – " + fmt.format(new Date(+start + 6 * 86400000))
  );
}
