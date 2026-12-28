import type { Evidence, Locale } from "../contracts/eventlink.ts";
import type { ConcertItem } from "./concerts.ts";
import { safeUrl } from "./format.ts";

type Kind = "performance" | "sale";
const encoder = new TextEncoder();

/** Accept actual UTC instants only, including subsecond timestamps. Date.parse
 * alone silently rolls invalid civil dates such as February 30 forward. */
function utc(value: string | null | undefined): string | null {
  if (
    !value ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(value)
  )
    return null;
  const instant = new Date(value);
  if (
    !Number.isFinite(instant.getTime()) ||
    instant.toISOString().slice(0, 19) !== value.slice(0, 19)
  )
    return null;
  return instant.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
}
function url(value: string | null): string | null {
  return value && !/[\x00-\x1f\x7f]/u.test(value) ? safeUrl(value) : null;
}
const authoritative = (e: Evidence, now: number) =>
  ["official_organizer", "authorized_seller"].includes(e.sourceType) &&
  !!url(e.url) &&
  !!utc(e.retrievedAt) &&
  Date.parse(e.retrievedAt) <= now;

/** RFC 5545 TEXT and 75-octet folding; do not split UTF-8 characters. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}
function fold(line: string): string {
  let bytes = 0,
    result = "";
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

/** Only a known catalog performance or a catalog sale with the explicit
 * authoritative sale-start claim can become an exported schedule entry.
 * A sale date is not derived from offer status, price or model prose. */
export function calendarTime(
  item: ConcertItem,
  kind: Kind,
  now: number,
): string | null {
  if (item.event.category !== "concert") return null;
  const at = kind === "performance" ? item.event.startsAt : item.onSaleAt;
  if (!at || !utc(at)) return null;
  if (
    kind === "sale" &&
    !item.event.evidence.some(
      (e) => e.claim === "ticket_sale_start" && authoritative(e, now),
    )
  )
    return null;
  return at;
}

export function concertCalendar(
  item: ConcertItem,
  kind: Kind,
  locale: Locale,
  now: Date,
) {
  const at = calendarTime(item, kind, now.getTime());
  if (!at || !Number.isFinite(now.getTime())) return null;
  const e = item.event;
  const isSale = kind === "sale";
  const source = isSale
    ? e.evidence.find(
        (s) =>
          s.claim === "ticket_sale_start" && authoritative(s, now.getTime()),
      )?.url
    : e.evidence.find(
        (s) =>
          url(s.url) === url(e.officialUrl) && authoritative(s, now.getTime()),
      )?.url;
  const link = url(source ?? null);
  const uid = Array.from(encoder.encode(e.id), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const prefix = isSale
    ? locale === "vi"
      ? "Mở bán vé: "
      : "Ticket sale: "
    : "";
  const description = isSale
    ? locale === "vi"
      ? "Mốc mở bán được nguồn ghi nhận; không xác nhận còn vé. Kiểm tra lại nguồn trước khi mua."
      : "Recorded sale launch only; does not confirm ticket availability. Recheck the source before booking."
    : locale === "vi"
      ? "Lịch diễn ghi nhận trong danh mục EventLink AI. Kiểm tra lại nguồn trước khi đi."
      : "Performance date recorded in EventLink AI. Recheck the source before travelling.";
  const start = utc(at)!;
  const candidateEnd = !isSale ? utc(e.endsAt) : null;
  // ICS has whole-second precision; omit an end that is not strictly later.
  const end = candidateEnd && candidateEnd > start ? candidateEnd : null;
  const location = [e.venue, e.city, e.country].filter(Boolean).join(", ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//EventLink AI//Concert calendar//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + uid + "-" + kind + "@eventlink-ai",
    "DTSTAMP:" + utc(now.toISOString()),
    "DTSTART:" + start,
    ...(end ? ["DTEND:" + end] : []),
    "SUMMARY:" + escapeText(prefix + e.title),
    ...(!isSale && location ? ["LOCATION:" + escapeText(location)] : []),
    "DESCRIPTION:" + escapeText(description),
    ...(link ? ["URL:" + link] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return {
    text: lines.map(fold).join("\r\n") + "\r\n",
    filename: "eventlink-" + kind + ".ics",
  };
}
