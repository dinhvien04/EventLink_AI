import type { Evidence, Locale, TicketStatus } from "../contracts/eventlink.ts";
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function money(
  value: number | null | undefined,
  currency: string | null | undefined,
  locale: Locale,
) {
  if (value == null || !Number.isFinite(value) || !currency)
    return locale === "vi" ? "Chưa rõ" : "Unknown";
  try {
    return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "VND" ? 0 : 2,
    }).format(value);
  } catch {
    return locale === "vi" ? "Chưa rõ" : "Unknown";
  }
}
export function dateTime(
  value: string | null | undefined,
  locale: Locale,
  timezone = "Asia/Ho_Chi_Minh",
) {
  if (!value || !Number.isFinite(Date.parse(value)))
    return locale === "vi" ? "Chưa rõ" : "Unknown";
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  };
  try {
    return new Intl.DateTimeFormat(
      locale === "vi" ? "vi-VN" : "en-GB",
      options,
    ).format(new Date(value));
  } catch {
    return (
      new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
        ...options,
        timeZone: "UTC",
      }).format(new Date(value)) + " UTC"
    );
  }
}
export function parseAmount(value: string): number | null {
  if (!value.trim()) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000
    ? amount
    : null;
}
export function totalAmounts(values: (number | null)[]) {
  const known = values.filter(
    (x): x is number => x !== null && Number.isFinite(x) && x >= 0,
  );
  const partial = known.length ? known.reduce((a, b) => a + b, 0) : null;
  return {
    total: known.length === values.length ? partial : null,
    partial,
    unknownCount: values.length - known.length,
  };
}
export function difference(baseline: number | null, comparison: number | null) {
  return baseline === null || comparison === null
    ? null
    : baseline - comparison;
}
export const ticketLabels: Record<TicketStatus, [string, string]> = {
  AVAILABLE_VERIFIED: ["Đã xác minh còn vé", "Availability verified"],
  ON_SALE_UNVERIFIED: [
    "Đang bán · chưa xác minh còn vé",
    "On sale · inventory unverified",
  ],
  UPCOMING_RELEASE: ["Sắp mở bán", "Upcoming release"],
  SOLD_OUT: ["Hết vé", "Sold out"],
  CLOSED_OR_ENDED: ["Đã đóng / kết thúc", "Closed / ended"],
  UNKNOWN: ["Chưa xác định", "Unknown"],
};

/** A verified status without fresh, authorized evidence must not be presented as verified. */
export function displayTicketStatus(
  status: TicketStatus,
  checkedAt: string | null | undefined,
  evidence: Evidence[],
  ids?: string[],
): TicketStatus {
  if (status !== "AVAILABLE_VERIFIED") return status;
  const authorized = evidence.some(
    (e) =>
      (!ids || ids.includes(e.id)) &&
      (e.sourceType === "official_organizer" ||
        e.sourceType === "authorized_seller") &&
      safeUrl(e.url) &&
      Number.isFinite(Date.parse(e.retrievedAt)) &&
      e.claim.trim(),
  );
  return checkedAt && Number.isFinite(Date.parse(checkedAt)) && authorized
    ? status
    : "UNKNOWN";
}
