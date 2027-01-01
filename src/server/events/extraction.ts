import { provinceNames } from "../../lib/catalog-location.ts";
import { createHash } from "node:crypto";
import type {
  Event,
  Evidence,
  SourceType,
  TicketOffer,
  TicketStatus,
} from "../../contracts/eventlink.ts";
import {
  cleanText,
  isRecord,
  safeText,
  suspiciousText,
} from "../search/types.ts";
import { canonicalUrl } from "../search/url.ts";
import type { Page } from "../search/reader.ts";
import { concertArtistFollowKey, isConcertLifecycle, occurrencePropertyId, occurrenceValue } from "../concerts/identity-primitives.ts";
export interface ExtractedEvent {
  scheduleState?: import("../concerts/identity-primitives.ts").ConcertLifecycle | "conflict";
  event: Event;
  sourceUrl: string;
  localDate: string | null;
  warnings: string[];
  /** Populated only by private concert collection. */
  concertDetails?: { artistNames: string[]; onSaleAt: string | null; detailDeclared: boolean; saleWindowAmbiguous: boolean; occurrenceCandidate?: string; selfDeclared?: boolean };
}
export interface TrustPolicy {
  sourceType: (url: string) => SourceType;
}
/** Exact explicitly reviewed hosts only; no reliance on URL keywords, search ranks, or self-proclaimed official badges. */
export function configuredTrust(
  env: Record<string, string | undefined> = process.env,
): TrustPolicy {
  const hosts = (value: string | undefined) =>
    new Set(
      (value ?? "")
        .split(",")
        .map((v) => v.trim().toLowerCase())
        .filter((v) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(v)),
    );
  const organizers = hosts(env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS),
    sellers = hosts(env.EVENTLINK_AUTHORIZED_SELLER_HOSTS);
  return {
    sourceType(url) {
      const normalized = canonicalUrl(url);
      if (!normalized) return "unknown";
      const { hostname, protocol } = new URL(normalized);
      if (protocol !== "https:") return "unknown";
      return organizers.has(hostname)
        ? "official_organizer"
        : sellers.has(hostname)
          ? "authorized_seller"
          : "unknown";
    },
  };
}
export const trusted = (type: SourceType) =>
  type === "official_organizer" || type === "authorized_seller";
export const stableId = (prefix: string, ...values: unknown[]) =>
  `${prefix}_${createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 24)}`;
const decode = (s: string) =>
  s.replace(
    /&(?:amp|lt|gt|quot|apos|nbsp|#39|#x27|#\d+|#x[0-9a-f]+);/gi,
    (m) => {
      const v = m.slice(1, -1).toLowerCase();
      const dictionary: Record<string, string> = {
        amp: "&",
        lt: "<",
        gt: ">",
        quot: '"',
        apos: "'",
        nbsp: " ",
        "#39": "'",
        "#x27": "'",
      };
      if (v in dictionary) return dictionary[v];
      if (v[0] === "#") {
        const n = v[1] === "x" ? parseInt(v.slice(2), 16) : Number(v.slice(1));
        if (
          Number.isInteger(n) &&
          n > 0 &&
          n <= 0x10ffff &&
          !(n >= 0xd800 && n <= 0xdfff)
        )
          return String.fromCodePoint(n);
      }
      return m;
    },
  );
const text = (value: unknown, max = 300): string | null =>
  typeof value === "string" ? safeText(decode(value), max) || null : null;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);
const record = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
const schemaName = (v: unknown) =>
  typeof v === "string" ? v.replace(/^https?:\/\/schema\.org\//i, "") : "";
const eventTypes = new Set([
  "Event",
  "EducationEvent",
  "BusinessEvent",
  "ChildrensEvent",
  "ComedyEvent",
  "CourseInstance",
  "DanceEvent",
  "DeliveryEvent",
  "EventSeries",
  "ExhibitionEvent",
  "Festival",
  "FoodEvent",
  "Hackathon",
  "LiteraryEvent",
  "MusicEvent",
  "PublicationEvent",
  "SaleEvent",
  "ScreeningEvent",
  "SocialEvent",
  "SportsEvent",
  "TheaterEvent",
  "VisualArtsEvent",
  "BroadcastEvent",
]);
/** Concert-only diagnostics are bounded codes; never expose source text/errors. */
function collectEvents(value: unknown, concertMode = false, diagnostics?: Set<string>): Record<string, unknown>[] {
  const output: Record<string, unknown>[] = [];
  let nodes = 0;
  function visit(v: unknown, depth: number) {
    if (depth > 12 || ++nodes > 300 || output.length >= 12) {
      if (concertMode) diagnostics?.add("STRUCTURED_TRAVERSAL_LIMIT");
      return;
    }
    if (Array.isArray(v)) {
      if (concertMode && v.length > 80) diagnostics?.add("STRUCTURED_TRAVERSAL_LIMIT");
      for (const item of v.slice(0, 80)) visit(item, depth + 1);
      return;
    }
    if (!isRecord(v)) return;
    const types = list(v["@type"]).map(schemaName);
    if (concertMode && types.some(t => ["EventSeries", "ItemList", "ListItem"].includes(t)))
      diagnostics?.add("STRUCTURED_LIST_CONTAINER");
    if (types.some((t) => eventTypes.has(t))) {
      if (!types.includes("EventSeries")) output.push(v);
      else if (concertMode) {
        // Schema.org EventSeries/subEvent: only explicitly materialized child
        // Event objects. Never synthesize occurrences from schedules, expand
        // @id/remote graphs, or inherit the series' dates, artists or offers.
        const children = list(v.subEvent);
        if (children.length > 80) diagnostics?.add("STRUCTURED_TRAVERSAL_LIMIT");
        for (const child of children.slice(0, 80)) {
          if (!isRecord(child) || !list(child["@type"]).map(schemaName).some(t => eventTypes.has(t))) {
            diagnostics?.add("SERIES_UNSUPPORTED_CHILD");
            continue;
          }
          visit(child, depth + 1);
        }
        if (!children.length) diagnostics?.add("SERIES_UNSUPPORTED_CHILD");
      }
      return;
    }
    for (const key of [
      "@graph",
      "mainEntity",
      "itemListElement",
      "item",
      "subEvent",
    ])
      if (key in v) visit(v[key], depth + 1);
  }
  visit(value, 0);
  return output;
}
// Parse the actual type attribute, not data-type or text inside other attributes.
function linkedData(attrs:string) {
  for (const match of attrs.matchAll(/(?:^|\s)([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g)) {
    if (match[1].toLowerCase()==="type")
      return /^application\/ld\+json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test((match[2]??match[3]??match[4]).trim());
  }
  return false;
}
function pageEvents(page: Page, concertMode = false, diagnostics?: Set<string>, discovery = false): Record<string, unknown>[] {
  const output: Record<string, unknown>[] = [];
  if (concertMode) diagnostics ??= new Set<string>();
  if (["application/json", "application/ld+json"].includes(page.contentType)) {
    try {
      return collectEvents(JSON.parse(page.content), concertMode, diagnostics);
    } catch {
      if (concertMode) diagnostics?.add("MALFORMED_STRUCTURED_DATA");
      return [];
    }
  }
  for (const tag of htmlTokens(page.content)) {
    if (
      tag.name !== "script" ||
      !tag.body ||
      !linkedData(tag.attrs)
    )
      continue;
    try {
      const events = collectEvents(JSON.parse(tag.body), concertMode, diagnostics);
      if (concertMode && output.length + events.length > 12) diagnostics?.add("STRUCTURED_TRAVERSAL_LIMIT");
      output.push(...(concertMode ? events.slice(0, 12 - output.length) : events));
    } catch {
      if (concertMode) diagnostics?.add("MALFORMED_STRUCTURED_DATA");
      /* malformed structured data is not evidence */
    }
    if (output.length >= 12) break;
  }
  // Some event pages report only the event-specific OpenGraph timestamp. Never use publication date as event date.
  if (!output.length && !(concertMode && (diagnostics?.has("STRUCTURED_LIST_CONTAINER") || diagnostics?.has("MALFORMED_STRUCTURED_DATA")))) {
    const meta = new Map<string, string>();
    for (const tag of htmlTokens(page.content)) {
      if (tag.name !== "meta") continue;
      const attrs = new Map<string, string>();
      for (const a of tag.attrs.matchAll(
        /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
      ))
        attrs.set(a[1].toLowerCase(), decode(a[2] ?? a[3]));
      const key = attrs.get("property") ?? attrs.get("name");
      const value = attrs.get("content");
      if (key && value) meta.set(key.toLowerCase(), value);
    }
    if (discovery && concertMode) {
      const candidate = labelledConcert(page);
      if (candidate) return [candidate];
    }
    const name = meta.get("og:title");
    const startDate = meta.get("event:start_time");
    if (name && startDate)
      output.push({
        "@type": "Event",
        name,
        startDate,
        endDate: meta.get("event:end_time"),
        description: meta.get("og:description"),
      });
    if (!output.length) {
      const title =
        name ??
        decode(
          page.content.match(/<h1\b[^>]*>([\s\S]{1,500}?)<\/h1>/i)?.[1] ?? "",
        );
      const body = visibleText(page);
      const dates = [...body.matchAll(
        /(?:ngày diễn ra|ngày tổ chức|ngày biểu diễn|ngày hòa nhạc|event date|date of event)\s*[:–-]\s*(?:(\d{4}-\d{2}-\d{2})|(\d{1,2})(?:[/.]|\s+tháng\s+)(\d{1,2})(?:[/.]|\s+năm\s+)(\d{4}))(?!\d)/giu,
      )];
      const dateValue = (d: RegExpMatchArray) => d[1] ?? `${d[4]}-${d[3].padStart(2, "0")}-${d[2].padStart(2, "0")}`;
      // Multiple different explicitly labelled dates are ambiguous, not permission to choose the first.
      const date = new Set(dates.map(dateValue)).size === 1 ? dates[0] : null;
      if (
        title &&
        date &&
        /workshop|hội thảo|hội chợ|ngày hội|sự kiện|triển lãm|festival|career fair|community|concert|hòa nhạc|hoà nhạc|đêm nhạc|liveshow|live show|lễ hội âm nhạc|training|seminar/iu.test(
          title,
        )
      ) {
        const start = dateValue(date);
        const city = body.match(
          /(?:thành phố|city)\s*[:–-]\s*(TP\.?\s*HCM|TP\.?\s*Hồ Chí Minh|Hồ Chí Minh|Ho Chi Minh City|HCMC|Sài Gòn|Saigon|Hà Nội|Hanoi|Đà Nẵng|Da Nang|Quảng Ngãi|Hải Phòng|Cần Thơ|Huế|Nha Trang|Đà Lạt|Vũng Tàu)(?=\s|[.!;,]|$)/iu,
        );
        output.push({
          "@type": "Event",
          name: title,
          startDate: start,
          description: meta.get("og:description"),
          _labelEvidence: date[0],
          ...(city
            ? { location: { address: { addressLocality: city[1] } } }
            : {}),
        });
      }
    }
  }
  return output.slice(0, 12);
}
/** Bounded, forward-only tokenizer: skip comments and raw-text/template elements,
 * including fake script/meta tags inside them. Not a general browser DOM parser. */
function* htmlTokens(
  html: string,
): Generator<{ name: string; attrs: string; body?: string; value?: string }> {
  const lower = html.toLowerCase();
  const rawElements = new Set([
    "script",
    "style",
    "noscript",
    "template",
    "iframe",
    "svg",
  ]);
  let pos = 0;
  while (pos < html.length) {
    const start = html.indexOf("<", pos);
    if (start < 0) {
      yield { name: "#text", attrs: "", value: html.slice(pos) };
      return;
    }
    if (start > pos)
      yield { name: "#text", attrs: "", value: html.slice(pos, start) };
    if (html.startsWith("<!--", start)) {
      const end = html.indexOf("-->", start + 4);
      if (end < 0) return;
      pos = end + 3;
      continue;
    }
    const head = html.slice(start, start + 2048);
    const match = head.match(/^<\s*(\/?[a-z][a-z0-9:-]*)\b/i);
    if (!match) {
      pos = start + 1;
      continue;
    }
    // Respect quotes in attributes (a literal '>' within a quoted attribute is not a tag boundary).
    let quote = "",
      end = start + match[0].length;
    for (; end < Math.min(html.length, start + 2048); end++) {
      const c = html[end];
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === '"' || c === "'") quote = c;
      else if (c === ">") break;
      if (c === "<" && !quote) break;
    }
    if (html[end] !== ">") {
      pos = start + 1;
      continue;
    }
    const name = match[1].toLowerCase(),
      attrs = html.slice(start + match[0].length, end);
    pos = end + 1;
    if (rawElements.has(name)) {
      const close = lower.indexOf(`</${name}`, pos);
      if (close < 0) return;
      const closeEnd = html.indexOf(">", close);
      if (closeEnd < 0) return;
      yield {
        name,
        attrs,
        body: name === "script" ? html.slice(pos, close) : undefined,
      };
      pos = closeEnd + 1;
      continue;
    }
    yield { name, attrs };
  }
}
export function visibleText(page: Page): string {
  if (page.contentType === "text/plain")
    return page.content.replace(/\s+/g, " ").trim().slice(0, 12_000);
  if (!["text/html", "application/xhtml+xml"].includes(page.contentType))
    return "";
  // Do not forward scripts, comments, navigation or raw HTML. All remaining text is still untrusted.
  const ignored = new Set(["head", "nav", "footer", "header"]);
  let suppressed: string | null = null;
  const parts: string[] = [];
  let size = 0;
  for (const tag of htmlTokens(page.content)) {
    if (suppressed) {
      if (tag.name === `/${suppressed}`) suppressed = null;
      continue;
    }
    if (ignored.has(tag.name)) {
      suppressed = tag.name;
      continue;
    }
    if (tag.name === "#text" && tag.value) {
      parts.push(tag.value);
      size += tag.value.length;
      if (size >= 24_000) break;
    }
  }
  return decode(parts.join(" ")).replace(/\s+/g, " ").trim().slice(0, 12_000);
}
const normalized = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const normalizeIdentity = normalized;
const vnCities: Record<string, string> = {
  ...Object.fromEntries([...provinceNames.flat(),"Hội An","Phan Thiết","Phú Quốc","Pleiku","Vân Đồn","Móng Cái"]
    .map(name=>[normalized(name),normalized(name)])),
  "ha noi":"ha noi", hanoi:"ha noi",
  "ho chi minh":"ho chi minh", hcm:"ho chi minh", hcmc:"ho chi minh",
  "sai gon":"ho chi minh", saigon:"ho chi minh",
  "da nang":"da nang", danang:"da nang", "quang ngai":"quang ngai",
  "hai phong":"hai phong", haiphong:"hai phong", "can tho":"can tho",
  hue:"hue", "nha trang":"nha trang", "da lat":"da lat", dalat:"da lat",
  "vung tau":"vung tau", "bien hoa":"bien hoa", "quy nhon":"quy nhon",
  "buon ma thuot":"buon ma thuot", "ha long":"ha long",
};
export function vietnamCity(value: string): string | null {
  const key = normalized(value).replace(/^(?:thanh pho|tp) /, "").replace(/ city$/, "");
  return Object.hasOwn(vnCities, key) ? vnCities[key] : null;
}
/** Explicit address components only, never infer location from the query or from unrelated page text. */
function addressCity(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parts = value.split(/[,;|]/).map(p => p.trim()).filter(Boolean);
  const trailing = parts.slice(-3).filter(p => !/^(?:vn|viet nam|vietnam)$/.test(normalized(p)));
  const last = trailing.at(-1);
  if (!last) return null;
  return vietnamCity(last) ? last : null;
}
/** Search-only plain HTML detail evidence. Requires a single visible concert H1,
 * one explicit date and one explicitly labelled venue/address. No news dates,
 * listing stubs, inferred city, guessed time or inventory; never used for verification/collection. */
function labelledConcert(page: Page): Record<string, unknown> | null {
  if (!["text/html", "application/xhtml+xml"].includes(page.contentType)) return null;
  const blocks: string[] = [], headings: string[] = [];
  let block = "", heading: string | null = null, ignored: string | null = null;
  const flush = () => { if (block.trim()) blocks.push(decode(block).replace(/\s+/g, " ").trim()); block = ""; };
  for (const tag of htmlTokens(page.content)) {
    if (ignored) { if (tag.name === "/" + ignored) ignored = null; continue; }
    if (["head","nav","header","footer"].includes(tag.name)) { ignored = tag.name; continue; }
    if (tag.name === "h1") heading = "";
    if (tag.name === "#text" && tag.value) {
      block += " " + tag.value;
      if (heading !== null) heading += " " + tag.value;
    }
    if (tag.name === "/h1" && heading !== null) { headings.push(decode(heading).trim()); heading = null; }
    if (/^\/?(?:p|div|li|h[1-6]|tr|section|article|main|br)$/.test(tag.name)) flush();
    if (blocks.length >= 500) break;
  }
  flush();
  const title = headings.length === 1 ? safeText(headings[0], 220) : "";
  if (!title || !concertTerms(title)) return null;
  const dates = new Map<string,string>(), locations = new Map<string,{venue:string;city:string}>();
  let incompleteLabel = false;
  for (const block of blocks) {
    const dateLabel = block.match(/^(?:thời gian(?:\s*\/\s*time|\s+diễn ra|\s+tổ chức)?|date\s*(?:&|and)\s*time|time|event date|date of event|ngày (?:diễn ra|tổ chức|biểu diễn|hòa nhạc))\s*[:–-]\s*(.{1,180})$/iu);
    if (dateLabel) {
      const explicitDates = [...dateLabel[1].matchAll(/(?<!\d)(?:(\d{4}-\d{2}-\d{2})|(\d{1,2})[/.](\d{1,2})[/.](\d{4})|(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4}))(?!\d)/giu)];
      if (!explicitDates.length) incompleteLabel = true;
      for (const match of explicitDates) {
        const date = match[1] ?? (match[4] ? `${match[4]}-${match[3].padStart(2,"0")}-${match[2].padStart(2,"0")}` : `${match[7]}-${match[6].padStart(2,"0")}-${match[5].padStart(2,"0")}`);
        // English-only numeric dates below 13/13 may be month/day or day/month.
        if (match[4] && Number(match[2]) <= 12 && Number(match[3]) <= 12 &&
            !/^(?:thời gian|ngày)/iu.test(dateLabel[0])) incompleteLabel = true;
        if (dates.has(date) && dates.get(date) !== dateLabel[0]) incompleteLabel = true;
        dates.set(date, dateLabel[0]);
      }
    }
    const location = block.match(/^(?:địa điểm(?:\s*\/\s*venue)?|venue|location)\s*[:–-]\s*(.{1,240})$/iu);
    if (location) {
      const venue = safeText(location[1], 180), city = addressCity(location[1]);
      if (venue && city) locations.set(normalized(venue), {venue,city});
      else incompleteLabel = true;
    }
  }
  if (incompleteLabel || dates.size !== 1 || locations.size !== 1) return null;
  const [date, label] = [...dates][0];
  const {venue,city} = [...locations.values()][0];
  // Only a single explicit 24-hour clock can be attached to the explicit day.
  // Ambiguous ranges or AM/PM stay date-only rather than inventing a clock.
  const clocks = [...label.matchAll(/(?<![\d:])([01]?\d|2[0-3])(?:h|:)([0-5]\d)(?![\d:])/giu)];
  const startDate = clocks.length === 1 && !/\b(?:am|pm)\b/i.test(label)
    ? `${date}T${clocks[0][1].padStart(2,"0")}:${clocks[0][2]}:00+07:00` : date;
  return {"@type":"MusicEvent",name:title,startDate,location:{name:venue,address:{addressLocality:city}},_labelEvidence:label,_discoveryLabel:true};
}
export const concertTerms = (value:string) => /\b(?:concerts?|hoa nhac|dem nhac|liveshows?|live shows?|le hoi am nhac|music festivals?)\b/.test(normalized(value));
/** Preserve diacritics and punctuation for distinct explicit performer names. */
export const concertArtistIdentity = (s: string) => s.normalize("NFC").toLocaleLowerCase("vi").replace(/\s+/gu, " ").trim();
function inferCategory(
  type: unknown,
  title: string,
  description: string | null,
): string {
  const t = list(type).map(schemaName);
  const value = normalized(`${title} ${description ?? ""}`);
  if (t.includes("MusicEvent") || concertTerms(title)) return "concert";
  if (
    /\b(?:career fair|job fair|viec lam|tuyen dung|ngay hoi nghe nghiep)\b/.test(
      value,
    )
  )
    return "career";
  if (
    t.includes("EducationEvent") ||
    t.includes("CourseInstance") ||
    t.includes("Hackathon") ||
    /\b(?:workshop|hoi thao|tap huan|lop hoc|hackathon|training|seminar)\b/.test(
      value,
    )
  )
    return "education";
  if (/\b(?:esports|e sports|the thao dien tu)\b/.test(value)) return "esports";
  if (concertTerms(value))
    return "concert";
  if (t.includes("SportsEvent")) return "sports";
  if (
    t.includes("ExhibitionEvent") ||
    /\b(?:trien lam|exhibition)\b/.test(value)
  )
    return "exhibition";
  if (
    t.some((x) =>
      [
        "Festival",
        "TheaterEvent",
        "VisualArtsEvent",
        "LiteraryEvent",
        "DanceEvent",
        "ScreeningEvent",
      ].includes(x),
    )
  )
    return "culture";
  if (
    t.includes("SocialEvent") ||
    /\b(?:community|cong dong|tinh nguyen|volunteer)\b/.test(value)
  )
    return "community";
  return "other";
}
function vnLocation(city: string | null, country: string | null): boolean {
  return (
    /^(?:vn|viet nam|vietnam)$/.test(normalized(country ?? "")) ||
    (!country && !!vietnamCity(city ?? ""))
  );
}
function parseDate(
  value: unknown,
  vietnam: boolean,
  strict = false,
): {
  timestamp: string | null;
  localDate: string | null;
  timezone: string | null;
} {
  const v = text(value, 80);
  if (!v || (strict && (typeof value !== "string" || value.trim() !== v)))
    return { timestamp: null, localDate: null, timezone: null };
  const match = v.match(
    /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/,
  );
  if (!match) return { timestamp: null, localDate: null, timezone: null };
  const day = match[1],
    stamp = Date.parse(`${day}T00:00:00Z`);
  if (
    !Number.isFinite(stamp) ||
    new Date(stamp).toISOString().slice(0, 10) !== day
  )
    return { timestamp: null, localDate: null, timezone: null };
  const invalidTime = Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4] ?? 0) > 59;
  if (strict && invalidTime) return { timestamp: null, localDate: null, timezone: null };
  if (!match[2] || invalidTime)
    return {
      timestamp: null,
      localDate: day,
      timezone: vietnam ? "Asia/Ho_Chi_Minh" : null,
    };
  const offset = match[5];
  if (strict && offset && offset !== "Z") {
    const hours = Number(offset.slice(1, 3)), minutes = Number(offset.slice(4));
    if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0) || offset === "-00:00")
      return { timestamp: null, localDate: null, timezone: null };
  }
  if (!offset && !vietnam)
    return { timestamp: null, localDate: day, timezone: null };
  const date = Date.parse(v + (offset ? "" : "+07:00"));
  if (strict && !Number.isFinite(date)) return { timestamp: null, localDate: null, timezone: null };
  return {
    timestamp: Number.isFinite(date) ? new Date(date).toISOString() : null,
    localDate: vietnam && Number.isFinite(date) ? new Date(date + 7 * 3600_000).toISOString().slice(0,10) : day,
    timezone:
      vietnam && (!offset || offset === "+07:00")
        ? "Asia/Ho_Chi_Minh"
        : offset === "Z"
          ? "UTC"
          : (offset ?? null),
  };
}
/** Explicit, valid ISO clock; no implicit timezone or rolled-over date. */
export const parseConcertInstant = (value: unknown): string | null => parseDate(value, false, true).timestamp;
/** Missing optional boundaries are distinct from explicitly invalid clock signals.
 * One rule for category status and event-wide sale metadata; never infer a time.
 */
function concertSaleWindow(offer: Record<string, unknown>) {
  const start = parseConcertInstant(offer.availabilityStarts);
  const end = parseConcertInstant(offer.availabilityEnds);
  const invalidStart = offer.availabilityStarts !== undefined && start === null;
  const invalidEnd = offer.availabilityEnds !== undefined && end === null;
  const conflicting = start !== null && end !== null && Date.parse(end) <= Date.parse(start);
  return { start, end, invalidStart, invalidEnd, conflicting };
}
function numericPrice(value: unknown): number | null {
  if (typeof value === "number")
    return Number.isFinite(value) && value >= 0 && value <= 1e12 ? value : null;
  if (typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value.trim()))
    return numericPrice(Number(value));
  return null;
}
// Expand only inline, named Offer children, never @id references or remote
// graphs. Keep every existing top-level identity before adding tiers. Aggregate
// stock, dates, currency and URLs cannot be attributed to an individual tier.
function ticketRows(value: unknown, diagnostics?: Set<string>) {
  const top = list(value);
  if (top.length > 12) diagnostics?.add("CONCERT_OFFER_LIMIT");
  const rows = top.slice(0, 12);
  for (const parent of top.slice(0, 12)) {
    if (!isRecord(parent) || schemaName(parent["@type"]) !== "AggregateOffer") continue;
    const children = list(parent.offers);
    if (children.length > 12) {
      diagnostics?.add("CONCERT_OFFER_LIMIT");
      continue;
    }
    for (const child of children) {
      if (!isRecord(child) || schemaName(child["@type"]) !== "Offer" || !text(child.name, 120)) continue;
      if (rows.length >= 12) {
        diagnostics?.add("CONCERT_OFFER_LIMIT");
        return rows;
      }
      // A parent may specify a different sale window. Nested tiers contribute
      // prices only; do not derive stock or release times from either level.
      rows.push({...child, availability: undefined, availabilityStarts: undefined, availabilityEnds: undefined});
    }
  }
  return rows;
}

function offerPrices(row: Record<string, unknown>, checked: number, vietnam: boolean) {
  const specs = list(row.priceSpecification);
  const spec = record(specs[0]);
  const simple = specs.length === 1 &&
    ["PriceSpecification", "UnitPriceSpecification"].includes(schemaName(spec["@type"])) &&
    Object.keys(spec).every(k => ["@type", "priceCurrency", "price", "valueAddedTaxIncluded"].includes(k));
  const code = (o: Record<string, unknown>) => text(o.priceCurrency, 10)?.toUpperCase();
  const declared = code(row);
  const currency = declared ?? (simple ? code(spec) : undefined);
  const amount = (v: unknown) => {
    // Grouped, whole VND only; no floating-point rounding or shorthand.
    if (currency === "VND" && typeof v === "string" && /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*$/.test(v.trim()))
      return numericPrice(v.replace(/[.,]/g, ""));
    const n = numericPrice(v);
    return currency === "VND" && !Number.isSafeInteger(n) ? null : n;
  };
  const direct = amount(row.price);
  const specified = simple ? amount(spec.price) : null;
  const low = amount(row.lowPrice), high = amount(row.highPrice);
  const price = direct ?? specified;
  // Price validity is independent of stock and schedule. Refuse an
  // ambiguous boundary instead of extending it to an assumed local hour.
  const outsideWindow = ["validFrom","validThrough","priceValidUntil"].some(key=>{
    if(row[key]===undefined)return false;
    const timestamp=parseDate(row[key],vietnam,true).timestamp;
    return !timestamp || (key==="validFrom" ? Date.parse(timestamp)>checked : Date.parse(timestamp)<=checked);
  });
  const conflict = outsideWindow || (row.price != null && direct === null) ||
    (row.lowPrice != null && low === null) || (row.highPrice != null && high === null) ||
    (row.priceCurrency != null && !declared) ||
    (row.priceSpecification != null && (!simple || specified === null ||
      (spec.priceCurrency != null && code(spec) !== currency) ||
      (direct !== null && direct !== specified))) ||
    (price !== null && ((low !== null && low !== price) || (high !== null && high !== price))) ||
    (low !== null && high !== null && low > high);
  return {currency:currency && /^[A-Z]{3}$/.test(currency) ? currency : null, price, low, high, conflict};
}

/** A supplied invalid/conflicting status is not equivalent to absence. */
function concertLifecycle(value: unknown) {
  if (value === undefined) return { state: null, invalid: false };
  const values = list(value).map(schemaName);
  const unique = [...new Set(values)];
  return unique.length === 1 && isConcertLifecycle(unique[0])
    ? { state: unique[0], invalid: false }
    : { state: null, invalid: true };
}
const validConcertAvailability = (raw: unknown): boolean => {
  if (raw === undefined) return true;
  const values = [...new Set(list(raw).map(schemaName))];
  return values.length === 1 && [
    "InStock", "LimitedAvailability", "SoldOut", "OutOfStock",
    "Discontinued", "PreOrder", "BackOrder", "OnlineOnly", "InStoreOnly", "PreSale",
  ].includes(values[0]);
};
function extractOfferStatus(
  offer: Record<string, unknown>,
  event: Record<string, unknown>,
  authority: boolean,
  checked: number,
  vietnam: boolean,
  concertMode = false,
  concertEnd: string | null = null,
): { status: TicketStatus; reason: string; signals: string[]; diagnostic?: "INVALID_OFFER_SALE_BOUNDARY" | "CONFLICTING_EVENT_LIFECYCLE" | "INVALID_CONCERT_AVAILABILITY" } {
  const rawAvailability = list(offer.availability).map(schemaName).filter(Boolean);
  const rawEventState = list(event.eventStatus).map(schemaName);
  const availability = concertMode ? [...new Set(rawAvailability)] : rawAvailability;
  const eventState = concertMode ? [...new Set(rawEventState)] : rawEventState;
  const window = concertMode ? concertSaleWindow(offer) : null;
  const start = window ? window.start : parseDate(offer.availabilityStarts, vietnam).timestamp;
  const end = window ? window.end : parseDate(offer.availabilityEnds, vietnam).timestamp;
  const salesStart = start ? Date.parse(start) : NaN;
  const salesEnd = end ? Date.parse(end) : NaN;
  const eventEnd = concertMode ? concertEnd : parseDate(event.endDate, vietnam).timestamp;
  const signals = [
    ...availability.map((a) => `availability=${a}`),
    ...eventState.filter(Boolean).map((a) => `eventStatus=${a}`),
    ...(start ? [`availabilityStarts=${start}`] : []),
    ...(end ? [`availabilityEnds=${end}`] : []),
    ...(window?.invalidStart ? ["availabilityStarts=invalid"] : []),
    ...(window?.invalidEnd ? ["availabilityEnds=invalid"] : []),
    ...(eventEnd ? [`endDate=${eventEnd}`] : []),
  ];
  if (concertMode && concertLifecycle(event.eventStatus).invalid)
    return { status: "UNKNOWN", reason: "Event lifecycle is invalid or contradictory.",
      signals, diagnostic: "CONFLICTING_EVENT_LIFECYCLE" };
  if (concertMode && !validConcertAvailability(offer.availability))
    return { status: "UNKNOWN", reason: "Inventory signal is invalid or contradictory.",
      signals, diagnostic: "INVALID_CONCERT_AVAILABILITY" };
  if (window && (window.invalidStart || window.invalidEnd))
    return {
      status: "UNKNOWN", reason: "Explicit sale boundary is invalid or ambiguous.",
      signals, diagnostic: "INVALID_OFFER_SALE_BOUNDARY",
    };
  if (!authority)
    return {
      status: "UNKNOWN",
      reason: "Source authority has not been verified.",
      signals,
    };
  if (window?.conflicting)
    return { status: "UNKNOWN", reason: "Conflicting availability or schedule signals.", signals };
  if (
    eventState.includes("EventPostponed") ||
    eventState.includes("EventRescheduled") ||
    eventState.includes("EventMovedOnline")
  )
    return {
      status: "UNKNOWN",
      reason: "The event has changed; confirm the current offer.",
      signals,
    };
  const matches = new Set<TicketStatus>();
  if (
    eventState.includes("EventCancelled") ||
    (eventEnd && Date.parse(eventEnd) <= checked) ||
    salesEnd <= checked
  )
    matches.add("CLOSED_OR_ENDED");
  if (salesStart > checked) matches.add("UPCOMING_RELEASE");
  if (
    availability.includes("InStock") ||
    availability.includes("LimitedAvailability")
  )
    matches.add("AVAILABLE_VERIFIED");
  if (availability.includes("SoldOut")) matches.add("SOLD_OUT");
  if (
    availability.includes("OutOfStock") ||
    availability.includes("Discontinued") ||
    availability.includes("PreOrder") ||
    availability.includes("BackOrder")
  )
    return {
      status: "UNKNOWN",
      reason: "Inventory or release semantics are ambiguous.",
      signals,
    };
  if (
    matches.size === 0 &&
    Number.isFinite(salesStart) &&
    salesStart <= checked &&
    (!Number.isFinite(salesEnd) || salesEnd > checked)
  )
    matches.add("ON_SALE_UNVERIFIED");
  if (matches.size !== 1)
    return {
      status: "UNKNOWN",
      reason: matches.size
        ? "Conflicting availability or schedule signals."
        : "No explicit category inventory or registration status.",
      signals,
    };
  const status = [...matches][0];
  return {
    status,
    reason:
      status === "AVAILABLE_VERIFIED"
        ? "Authorized source explicitly reports inventory at the observed time; it may change."
        : status === "ON_SALE_UNVERIFIED"
          ? "Sales period has started; this does not prove remaining inventory."
          : "Authorized source reports this state or schedule.",
    signals,
  };
}
function relativeUrl(value: unknown, base: string): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    return canonicalUrl(new URL(value, base).href);
  } catch {
    return null;
  }
}
function evidenceFor(
  page: Page,
  sourceType: SourceType,
  title: string,
  claim: string,
  excerpt: string | null,
  extra?: string,
): Evidence {
  return {
    id: stableId("ev", page.url, page.retrievedAt, claim, excerpt),
    url: canonicalUrl(page.url) ?? page.url,
    title,
    sourceType,
    retrievedAt: page.retrievedAt,
    claim,
    excerpt,
    limitations:
      extra ??
      (trusted(sourceType)
        ? "Public page evidence, not guaranteed real-time inventory."
        : "Source identity not independently verified; treat as a discovery lead."),
  };
}
export function extractEvents(
  page: Page,
  trust: TrustPolicy,
  now = Date.now(),
  concertMetadata = false,
  diagnostics?: Set<string>,
  discovery = false,
): ExtractedEvent[] {
  if (!canonicalUrl(page.url) || !Number.isFinite(Date.parse(page.retrievedAt)))
    return [];
  const sourceType = trust.sourceType(page.url);
  const authority = trusted(sourceType);
  const checked = Date.parse(page.retrievedAt);
  const fresh = checked <= now + 5000 && now - checked <= 120_000;
  const visible = visibleText(page);
  const injection = suspiciousText(visible);
  const output: ExtractedEvent[] = [];
  if (concertMetadata) diagnostics ??= new Set<string>();
  const rawEvents = pageEvents(page, concertMetadata, diagnostics, discovery);
  if (concertMetadata && rawEvents.length > 1) diagnostics?.add("STRUCTURED_LIST_CONTAINER");
  const eventWideLabels = rawEvents.length === 1 && !diagnostics?.has("STRUCTURED_LIST_CONTAINER") && !(discovery && rawEvents[0]._discoveryLabel === true);
  // An obviously malicious or challenge page is not reliable evidence, even if it contains plausible markup.
  if (
    injection ||
    /\b(?:verify you are human|captcha challenge|access denied|sign in to continue)\b/i.test(
      visible,
    )
  )
    return [];
  for (const raw of rawEvents) {
    const title = text(raw.name, 220);
    const url = canonicalUrl(page.url)!;
    const eventUrl = relativeUrl(raw.url, page.url);
    const invalidDeclaredUrl = concertMetadata && raw.url != null && !eventUrl;
    const offPage = invalidDeclaredUrl || (typeof raw.url === "string" && raw.url.length > 0 && eventUrl !== url);
    // Link-only listing stubs are expected; the collector validates and reads
    // the exact detail URL. Missing identity on an inline concert is partial.
    const isConcert = inferCategory(raw["@type"], title ?? "", text(raw.description, 400)) === "concert";
    if (invalidDeclaredUrl && isConcert) diagnostics?.add("CONCERT_EVENT_URL_INVALID");
    if (!title) {
      if (concertMetadata && isConcert && !offPage) diagnostics?.add("CONCERT_IDENTITY_MISSING");
      continue;
    }
    const loc = record(raw.location);
    const addr = record(loc.address);
    const city = text(addr.addressLocality, 100) ?? (discovery ? addressCity(loc.address) ?? addressCity(addr.streetAddress) : null);
    const country = text(
      isRecord(addr.addressCountry)
        ? addr.addressCountry.name
        : addr.addressCountry,
      100,
    );
    const venue = text(loc.name, 180) ?? text(raw.location, 180);
    const vietnam = vnLocation(city, country);
    const start = parseDate(raw.startDate, vietnam, concertMetadata);
    let end = parseDate(raw.endDate, vietnam, concertMetadata);
    // Do not invent event dates from search results. Date-only values remain explicitly un-timed.
    if (!start.localDate) {
      if (concertMetadata && isConcert && !offPage) diagnostics?.add("CONCERT_DATE_INVALID");
      continue;
    }
    if (concertMetadata && isConcert && !offPage && raw.endDate != null && !end.localDate)
      diagnostics?.add("CONCERT_END_DATE_INVALID");
    if (concertMetadata && isConcert && end.localDate &&
        ((start.timestamp && end.timestamp && end.timestamp < start.timestamp) ||
          (!(start.timestamp && end.timestamp) && end.localDate < start.localDate))) {
      diagnostics?.add("CONFLICTING_EVENT_TIME");
      end = { timestamp: null, localDate: null, timezone: null };
    }
    const organizer =
      text(record(raw.organizer).name, 180) ?? text(raw.organizer, 180);
    const officialUrl = authority ? url : null;
    const id = stableId(
      "event",
      normalized(title),
      start.timestamp ?? start.localDate,
      normalized(city ?? ""),
      normalized(venue ?? ""),
      city || venue ? "" : url,
    );
    const description = text(raw.description, 400);
    const evidence: Evidence[] = [];
    const warnings: string[] = [];
    const add = (
      claim: string,
      excerpt: string | null,
      limitation?: string,
    ) => {
      const e = evidenceFor(
        page,
        sourceType,
        title,
        claim,
        excerpt,
        limitation,
      );
      evidence.push(e);
      return e.id;
    };
    add(
      "event_identity",
      `name=${title}; ${text(raw._labelEvidence, 120) ?? `startDate=${text(raw.startDate, 80)}`}${end.localDate ? `; endDate=${text(raw.endDate, 80)}` : ""}`,
    );
    const lifecycle = concertMetadata && isConcert ? concertLifecycle(raw.eventStatus) : null;
    if (lifecycle?.invalid) diagnostics?.add("CONFLICTING_EVENT_LIFECYCLE");
    // Internal collision hint only, even for listing records. It is not
    // direct evidence or a provider-approved immutable showing identifier.
    const ids = concertMetadata && isConcert && authority && fresh ? list(raw.identifier) : [];
    const candidate = ids.length === 1 ? ids[0] : null;
    const occurrenceCandidate = isRecord(candidate) && list(candidate["@type"]).map(schemaName).includes("PropertyValue") &&
      occurrencePropertyId(candidate.propertyID) && occurrenceValue(candidate.value)
      ? "identifier.propertyID=" + candidate.propertyID + "; value=" + candidate.value : undefined;
    if (concertMetadata && isConcert && authority && fresh && eventWideLabels && !offPage) {
      if (lifecycle?.state)
        add("event_lifecycle", "eventStatus=" + lifecycle.state,
          "Explicit event lifecycle; not a ticket stock claim.");
      // A publisher identifier is only a candidate. Lead must separately approve
      // this exact property as a durable individual occurrence identifier.
      if (occurrenceCandidate)
        add("concert_occurrence_identifier",
          occurrenceCandidate,
          "Publisher-declared identifier; durability and individual showing scope require source-specific approval.");
    }
    if (venue || city || country)
      add("location", [venue, city, country].filter(Boolean).join("; "));
    if (organizer) add("organizer", organizer);
    if (officialUrl)
      add(
        "official_source",
        `Source was matched to a reviewed ${sourceType} HTTPS host.`,
      );
    else warnings.push("OFFICIAL_SOURCE_UNVERIFIED");
    if (!start.timestamp) warnings.push("EVENT_TIME_UNVERIFIED");
    if (!fresh) warnings.push("STALE_SOURCE");
    if (eventUrl && eventUrl !== url)
      add(
        "published_event_link",
        eventUrl,
        "Page-declared link; link ownership and target not verified.",
      );
    const accessibilityParts: string[] = [];
    // Explicit structured accessibility properties only, not inferred from venue name or generic accessibility icons.
    for (const r of [raw, loc]) {
      if (r.wheelchairAccessible === true || r.wheelchairAccessible === false)
        accessibilityParts.push(
          `wheelchairAccessible=${r.wheelchairAccessible}`,
        );
      const access = text(r.accessibilitySummary, 300);
      if (access) accessibilityParts.push(access);
    }
    if (eventWideLabels) {
      const label = visible.match(
        /(?:wheelchair accessibility|tiếp cận xe lăn|hỗ trợ xe lăn)\s*[:–-]\s*(yes|no|có|không|wheelchair accessible|not wheelchair accessible)(?=\s|[.!;,]|$)/iu,
      );
      if (label) accessibilityParts.push(label[0]);
    }
    const accessDetails =
      authority && accessibilityParts.length
        ? [...new Set(accessibilityParts)].join("; ").slice(0, 350)
        : null;
    const accessEvidence = accessDetails
      ? [add("accessibility", accessDetails)]
      : [];
    const conditions =
      text(raw.registrationRequirements, 300) ??
      text(raw.attendeeRequirements, 300);
    if (conditions) add("registration_conditions", conditions);
    const offers: TicketOffer[] = [];
    const rows = ticketRows(raw.offers, concertMetadata ? diagnostics : undefined);
    for (const candidate of rows) {
      if (!isRecord(candidate)) continue;
      const offerType = list(candidate["@type"]).map(schemaName);
      if (
        offerType.length &&
        offerType.every((t) => t && t !== "Offer" && t !== "AggregateOffer")
      )
        continue;
      const category = text(candidate.name, 120) ?? "Unspecified ticket";
      const offerUrl = relativeUrl(candidate.url, page.url);
      const offerId = stableId(
        "offer",
        id,
        normalized(category),
        text(candidate.sku, 100) ?? "",
        offerUrl ?? "",
      );
      const { currency, price, low, high, conflict } = offerPrices(candidate, checked, vietnam);
      let priceMin = authority && fresh && currency ? (price ?? low) : null,
        priceMax = authority && fresh && currency ? (price ?? high) : null;
      if (conflict) {
        priceMin = null;
        priceMax = null;
        warnings.push("CONFLICTING_PRICE");
      }
      const seat = normalized(category);
      const seatingType =
        /\b(?:standing|ve dung)\b/.test(seat) &&
        !/\b(?:seated|ve ngoi)\b/.test(seat)
          ? "standing"
          : /\b(?:seated|ve ngoi)\b/.test(seat) &&
              !/\b(?:standing|ve dung)\b/.test(seat)
            ? "seated"
            : "unknown";
      const classification = extractOfferStatus(
        candidate,
        raw,
        authority && fresh,
        checked,
        vietnam,
        concertMetadata,
        end.timestamp,
      );
      let status = classification.status;
      let explanation = classification.reason;
      if (classification.diagnostic) diagnostics?.add(classification.diagnostic);
      if (concertMetadata && classification.reason === "Conflicting availability or schedule signals.")
        diagnostics?.add("CONFLICTING_OFFER_STATUS");
      if (
        (status === "AVAILABLE_VERIFIED" || (concertMetadata && status === "SOLD_OUT")) &&
        (!text(candidate.name, 120) || offerType.includes("AggregateOffer"))
      ) {
        status = "UNKNOWN";
        explanation =
          "Stock signal does not identify a specific ticket category.";
      }
      if (!fresh) {
        status = "UNKNOWN";
        explanation = "Source observation is stale.";
      }
      const evidenceIds = [
        add(
          "ticket_offer",
          `category=${category}${currency && priceMin !== null ? `; priceMin=${priceMin} ${currency}` : ""}${currency && priceMax !== null ? `; priceMax=${priceMax} ${currency}` : ""}`,
        ),
      ];
      if (classification.signals.length)
        evidenceIds.push(
          add(
            "ticket_status",
            `category=${category}; ${classification.signals.join("; ")}`.slice(
              0,
              400,
            ),
            explanation,
          ),
        );
      const bookingUrl =
        offerUrl && trusted(trust.sourceType(offerUrl)) ? offerUrl : null;
      offers.push({
        id: offerId,
        category,
        seatingType,
        priceMin,
        priceMax,
        currency: authority ? currency : null,
        status,
        bookingUrl,
        checkedAt: fresh ? new Date(checked).toISOString() : null,
        evidenceIds,
        explanation,
      });
    }
    // Only a single event identity and an explicitly labelled status on a reviewed source can support event-wide registration status.
    // A button, generic CTA, search snippet, or other event's text never establishes remaining capacity.
    const freeLabel =
      eventWideLabels
        ? visible.match(
            /(?:registration fee|admission fee|ticket price|phí đăng ký|phí tham gia|giá vé)\s*[:–-]\s*(free of charge|free|miễn phí)(?=\s|[.!;,]|$)/iu,
          )?.[0]
        : undefined;
    if (!offers.length && authority && fresh && eventWideLabels) {
      const statuses = [
        ...visible.matchAll(
          /(?:trạng thái đăng ký|tình trạng đăng ký|registration status|ticket status|tình trạng vé)\s*[:–-]\s*(đang mở đăng ký|đang mở bán|đã đóng đăng ký|hết vé|sold out|registration closed|closed|registration open|open for registration|on sale|open)(?=\s|[.!;,]|$)/giu,
        ),
      ];
      const labels = [...new Set(statuses.map((m) => normalizeIdentity(m[1])))];
      if (labels.length) {
        const mapped = new Set<TicketStatus>(
          labels.map((label) =>
            ["het ve", "sold out"].includes(label)
              ? "SOLD_OUT"
              : ["da dong dang ky", "registration closed", "closed"].includes(
                    label,
                  )
                ? "CLOSED_OR_ENDED"
                : "ON_SALE_UNVERIFIED",
          ),
        );
        const status = mapped.size === 1 ? [...mapped][0] : "UNKNOWN";
        const explanation =
          mapped.size === 1
            ? "Explicit event-wide registration label, not proof of remaining category inventory."
            : "Conflicting registration status labels.";
        const evidenceId = add(
          "registration_status",
          statuses
            .map((m) => m[0])
            .join("; ")
            .slice(0, 350),
          explanation,
        );
        const isFree = raw.isAccessibleForFree === true || !!freeLabel;
        const freeEvidence = isFree
          ? [add("free_admission", freeLabel ?? "isAccessibleForFree=true")]
          : [];
        offers.push({
          id: stableId("offer", id, "registration"),
          category: "Event registration",
          seatingType: "unknown",
          priceMin: isFree ? 0 : null,
          priceMax: isFree ? 0 : null,
          currency: isFree && vietnam ? "VND" : null,
          status,
          bookingUrl: null,
          checkedAt: new Date(checked).toISOString(),
          evidenceIds: [evidenceId, ...freeEvidence],
          explanation,
        });
      }
    }
    // Explicit event free admission is distinct from availability. Do not infer currency or inventory.
    if (
      !offers.length &&
      (raw.isAccessibleForFree === true || !!freeLabel) &&
      authority
    ) {
      const evidenceId = add(
        "free_admission",
        freeLabel ?? "isAccessibleForFree=true",
        "Free admission does not prove remaining registration capacity.",
      );
      offers.push({
        id: stableId("offer", id, "free"),
        category: "Free admission",
        seatingType: "unknown",
        priceMin: 0,
        priceMax: 0,
        currency: vietnam ? "VND" : null,
        status: "UNKNOWN",
        bookingUrl: null,
        checkedAt: fresh ? new Date(checked).toISOString() : null,
        evidenceIds: [evidenceId],
        explanation:
          "Free admission is explicitly stated; registration availability is unknown.",
      });
    }
    // No trustworthy ticket stock is implied when the event has no Offer.
    if (
      !offers.length &&
      authority &&
      fresh &&
      (list(raw.eventStatus).map(schemaName).includes("EventCancelled") ||
        (end.timestamp && Date.parse(end.timestamp) <= checked))
    ) {
      const evidenceId = add(
        "event_closed",
        `eventStatus=${text(raw.eventStatus, 100) ?? "unspecified"}; endDate=${end.timestamp ?? "unknown"}`,
      );
      offers.push({
        id: stableId("offer", id, "event-wide"),
        category: "Event admission",
        seatingType: "unknown",
        priceMin: null,
        priceMax: null,
        currency: null,
        status: "CLOSED_OR_ENDED",
        bookingUrl: null,
        checkedAt: new Date(checked).toISOString(),
        evidenceIds: [evidenceId],
        explanation:
          "Official event page reports cancellation or an elapsed end time.",
      });
    }
    // Contradictory duplicate categories must not silently pick an availability signal.
    const merged = new Map<string, TicketOffer>();
    for (const offer of offers) {
      const old = merged.get(offer.id);
      if (!old) {
        merged.set(offer.id, offer);
        continue;
      }
      if (
        old.status !== offer.status ||
        old.priceMin !== offer.priceMin ||
        old.priceMax !== offer.priceMax ||
        old.currency !== offer.currency ||
        (concertMetadata && concertArtistIdentity(old.category) !== concertArtistIdentity(offer.category))
      ) {
        merged.set(offer.id, {
          ...old,
          status: "UNKNOWN",
          priceMin: null,
          priceMax: null,
          currency: null,
          ...(concertMetadata ? { bookingUrl: null, checkedAt: null } : {}),
          evidenceIds: [...new Set([...old.evidenceIds, ...offer.evidenceIds])],
          explanation: "Conflicting duplicate offer data.",
        });
        warnings.push("CONFLICTING_OFFER");
      }
    }
    // Only collector mode adds these claims; ordinary search and verify are unchanged.
    const category = inferCategory(raw["@type"], title, description);
    let concertDetails: ExtractedEvent["concertDetails"];
    if (concertMetadata && category === "concert" && authority && fresh) {
      const artists = new Map<string, string>();
      if (list(raw.performer).length > 24) diagnostics?.add("CONCERT_PERFORMER_LIMIT");
      for (const performer of list(raw.performer).slice(0, 24)) {
        if (isRecord(performer) && performer["@type"] !== undefined &&
            !list(performer["@type"]).map(schemaName).some(t => ["Person", "MusicGroup", "PerformingGroup", "Organization"].includes(t)))
          continue;
        const rawName = isRecord(performer) ? performer.name : performer;
        if (typeof rawName !== "string" || rawName.length > 120) continue;
        const name = text(rawName, 120);
        if (!name || !normalized(name) || /^(?:https?:|@|tba\b|tbd\b|unknown\b|chua cong bo\b|dang cap nhat\b)/i.test(name) ||
            /^(?:tba|tbd|unknown|chua cong bo|dang cap nhat)$/.test(normalized(name))) continue;
        const identity = concertArtistFollowKey(rawName) && concertArtistFollowKey(name);
        if (!identity) continue;
        if (!artists.has(identity)) {
          if (artists.size >= 12) { diagnostics?.add("CONCERT_PERFORMER_LIMIT"); break; }
          artists.set(identity, name);
        }
      }
      const artistNames = [...artists.values()];
      if (artistNames.length)
        add("artist_names", "performer.name=" + artistNames.join("; "),
          "Explicit published performers; may not be a complete lineup.");
      // Event-wide release is only unambiguous if all reported offers specify
      // the same precise, timezone-qualified availabilityStarts. No event-date inference.
      const rawOffers = rows;
      const windows = rawOffers.slice(0, 12).map(o => {
        if (!isRecord(o)) return null;
        const types = list(o["@type"]).map(schemaName).filter(Boolean);
        if (types.length && !types.some(t => t === "Offer" || t === "AggregateOffer")) return null;
        return concertSaleWindow(o);
      });
      const starts = windows.map(window => !window || window.invalidStart || window.invalidEnd || window.conflicting ? null : window.start);
      const conflictingStarts = new Set(starts.filter(at => at !== null)).size > 1;
      const lifecycleSuppressesSale = lifecycle?.invalid || (lifecycle?.state != null && lifecycle.state !== "EventScheduled");
      const saleWindowAmbiguous = Boolean(lifecycleSuppressesSale) || conflictingStarts || windows.some(window =>
        window && (window.invalidStart || window.invalidEnd || window.conflicting));
      const onSaleAt = !lifecycleSuppressesSale && rawOffers.length > 0 && rawOffers.length <= 12 &&
        starts[0] && starts.every(at => at === starts[0]) ? starts[0] : null;
      if (conflictingStarts) diagnostics?.add("CONFLICTING_ON_SALE_AT");
      if (onSaleAt)
        add("ticket_sale_start", "Offer.availabilityStarts=" + onSaleAt,
          "Explicit common sales-start timestamp, not proof of remaining inventory.");
      concertDetails = {
        artistNames,
        onSaleAt,
        detailDeclared: offPage,
        ...(discovery && eventUrl === url ? {selfDeclared:true} : {}),
        saleWindowAmbiguous,
        ...(occurrenceCandidate ? { occurrenceCandidate } : {}),
      };
    }
    const schedule = discovery && authority && fresh && !offPage ? concertLifecycle(raw.eventStatus) : null;
    output.push({
      ...(schedule?.invalid ? {scheduleState:"conflict" as const} : schedule?.state ? {scheduleState:schedule.state} : {}),
      sourceUrl: url,
      localDate: start.localDate,
      warnings,
      ...(concertDetails ? { concertDetails } : {}),
      event: {
        id,
        title,
        category,
        organizer,
        startsAt: start.timestamp,
        endsAt: end.timestamp,
        timezone: start.timezone,
        venue,
        city,
        country,
        officialUrl,
        offers: [...merged.values()].map(o => lifecycle && (lifecycle.invalid ||
          (lifecycle.state !== null && lifecycle.state !== "EventScheduled")) &&
          o.status !== "UNKNOWN" && !(lifecycle.state === "EventCancelled" && o.status === "CLOSED_OR_ENDED")
          ? { ...o, status: "UNKNOWN" as const, explanation: "Event lifecycle requires a new verified offer observation." }
          : o),
        accessibility: {
          status: accessDetails ? "verified" : "unknown",
          details: accessDetails,
          evidenceIds: accessEvidence,
        },
        evidence,
        registrationConditions: conditions,
        description,
      },
    });
  }
  return output;
}
/** One-hop listing candidates; never dereference JSON-LD @context/@id or scripts.
 * The collector applies the reviewed-origin/path/transport policy before reads.
 */
export function concertListingLinks(page: Page): { urls: string[]; truncated: boolean; unsafe: boolean } {
  const urls = new Set<string>();
  let truncated = false;
  let unsafe = false;
  const rawEvents = pageEvents(page, true);
  if (rawEvents.length >= 12) truncated = true;
  const MAX_LINKS = 32;
  const detailPath = (url: string): boolean => {
    const path = new URL(url).pathname;
    // Narrow HTML/plain ItemList hints; explicit Event.url need not follow this convention.
    return /(?:^|\/)(?:events?|concerts?|shows?|su-kien|hoa-nhac)\/[^/]+/i.test(path) &&
      !/(?:^|\/)(?:page|pages|pagination|calendar|category|categories|search|tags?|filter|archive)(?:\/|$)/i.test(path);
  };
  function addLink(value: unknown, explicitEvent: boolean) {
    const url = relativeUrl(value, page.url);
    if (!url) {
      if (explicitEvent && typeof value === "string" && value.length > 0) unsafe = true;
      return;
    }
    if (url === canonicalUrl(page.url) || (!explicitEvent && !detailPath(url))) return;
    if (urls.has(url)) return;
    if (urls.size >= MAX_LINKS) { truncated = true; return; }
    urls.add(url);
  }
  for (const event of rawEvents) addLink(event.url, true);
  // Schema.org ItemList/ListItem URLs are useful even when a listing omits full Event data.
  // Do not follow arbitrary object links or remote graph references.
  function listLinks(value: unknown) {
    let nodes = 0;
    function visit(v: unknown, depth: number, inList = false) {
      if (depth > 12 || ++nodes > 300) { truncated = true; return; }
      if (Array.isArray(v)) {
        if (v.length > 80) truncated = true;
        for (const child of v.slice(0, 80)) visit(child, depth + 1, inList);
        return;
      }
      if (typeof v === "string" && inList) { addLink(v, false); return; }
      if (!isRecord(v)) return;
      const types = list(v["@type"]).map(schemaName);
      if (types.includes("EventSeries")) {
        for (const child of list(v.subEvent).slice(0, 80)) {
          if (isRecord(child) && list(child["@type"]).map(schemaName).some(t => eventTypes.has(t)))
            visit(child, depth + 1, false);
        }
        return;
      }
      const isEvent = types.some(t => eventTypes.has(t));
      if (isEvent) { addLink(v.url, true); return; }
      const itemList = inList || types.includes("ItemList") || types.includes("ListItem");
      if (itemList) addLink(v.url, false);
      for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) {
        if (key in v) visit(v[key], depth + 1, itemList || key === "itemListElement");
      }
    }
    visit(value, 0);
  }
  if (["application/json", "application/ld+json"].includes(page.contentType)) {
    try { listLinks(JSON.parse(page.content)); } catch { /* malformed data is not evidence */ }
  } else if (["text/html", "application/xhtml+xml"].includes(page.contentType)) {
    let ignored: string | null = null;
    for (const tag of htmlTokens(page.content)) {
      if (ignored) {
        if (tag.name === "/" + ignored) ignored = null;
        continue;
      }
      if (["nav", "footer", "header"].includes(tag.name)) { ignored = tag.name; continue; }
      if (tag.name === "script" && tag.body &&
          linkedData(tag.attrs)) {
        try { listLinks(JSON.parse(tag.body)); } catch { /* malformed data is not evidence */ }
      }
      if (tag.name !== "a") continue;
      const href = tag.attrs.match(/(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/i);
      if (href) addLink(decode(href[1] ?? href[2] ?? href[3]), false);
    }
  }
  return { urls: [...urls], truncated, unsafe };
}
export function safePageExcerpt(page: Page, query?: string): string | null {
  const words = normalizeIdentity(query ?? "")
    .split(" ")
    .filter((w) => w.length > 2);
  const lines = visibleText(page)
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => safeText(s, 400))
    .filter(Boolean);
  const ranked = lines
    .map((line) => ({
      line,
      score: words.filter((word) => normalizeIdentity(line).includes(word))
        .length,
    }))
    .sort((a, b) => b.score - a.score);
  return (
    cleanText(
      ranked
        .slice(0, 4)
        .map((x) => x.line)
        .join(" "),
      1200,
    ) || null
  );
}
