import {
  ticketMention,
  artistMention,
  calendarDays,
  oceanPark,
  parkingSubject,
  venueMention,
} from "./concierge-slots.ts";
import type {
  SearchEventsRequest,
  EventCategory,
} from "../contracts/eventlink.ts";
import { matchesCatalogLocation, provinceNames } from "./catalog-location.ts";
import { vietnamDate } from "./preferences.ts";
import { vietnamDayStart } from "./event-lifecycle.ts";

export type Conversation = SearchEventsRequest & {
  people: number;
  index?: number;
  count?: number;
  near?: string;
  eventName?: string;
  artist?: string;
  ticketType?: ReturnType<typeof ticketMention>;
  paidOnly?: boolean;
  pendingAction?: "inventory" | "quote";
  pending?: ("city" | "event" | "date" | "selection")[];
  parking?: boolean;
  reset?: boolean;
  evening?: boolean;
  wheelchair?: boolean;
  intent:
    | "search"
    | "detail"
    | "countdown"
    | "standing"
    | "filterTickets"
    | "compare"
    | "plan"
    | "blocked"
    | "model"
    | "clarify";
};
export const normalizeWords = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const cities = [
  ...provinceNames.flat(),
  "Đà Lạt",
  "Nha Trang",
  "Biên Hòa",
  "Hạ Long",
  "Vũng Tàu",
  "Quy Nhơn",
  "Hội An",
  "Phan Thiết",
  "Phú Quốc",
  "Buôn Ma Thuột",
  "Vân Đồn",
  "Móng Cái",
  "Pleiku",
];
const aliases = new Map([
  ...cities.map((c) => [normalizeWords(c), c] as const),
  ...["hn", "hanoi"].map((x) => [x, "Hà Nội"] as const),
  ...["tp hcm", "tphcm", "hcm", "hcmc", "sai gon", "saigon", "sg"].map(
    (x) => [x, "Hồ Chí Minh"] as const,
  ),
  ["bariavungtau", "Bà Rịa - Vũng Tàu"] as const,
  ["dalat", "Đà Lạt"] as const,
  ["haiphong", "Hải Phòng"] as const,
  ["danang", "Đà Nẵng"] as const,
]);
const themes: [RegExp, EventCategory][] = [
  [
    /\b(concerts?|conert|concer|consert|dem nhac|am nhac|hoa nhac|live show|music)\b/,
    "concert",
  ],
  [/\b(esports?|the thao dien tu)\b/, "esports"],
  [/\b(the thao|sports?|marathon|chay bo)\b/, "sports"],
  [/\b(trien lam|exhibitions?)\b/, "exhibition"],
  [/\b(le hoi|festivals?|van hoa)\b/, "culture"],
  [/\b(viec lam|career|job fair)\b/, "career"],
  [/\b(cong dong|community)\b/, "community"],
  [/\b(workshops?|hoc thuat|education)\b/, "education"],
];
const day = 86400000;
function dates(q: string, now: number) {
  const start = vietnamDayStart(now),
    d = new Date(start + 7 * 3600000),
    monday = -((d.getUTCDay() + 6) % 7);
  const range = (a: number, b = a) => [
    vietnamDate(start + a * day),
    vietnamDate(start + b * day),
  ];
  if (/thang (toi|sau)|next month/.test(q)) {
    const month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    return [
      vietnamDate(month),
      vietnamDate(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)),
    ];
  }
  if (/cuoi tuan|weekend/.test(q)) {
    const next = /cuoi tuan (sau|toi)|next weekend/.test(q) ? 7 : 0;
    return range(Math.max(0, monday + 5 + next), monday + 6 + next);
  }
  if (/tuan (toi|sau)|next week/.test(q)) return range(monday + 7, monday + 13);
  if (/tuan nay|this week/.test(q)) return range(0, monday + 6);
  if (/\b(ngay kia|day after tomorrow)\b/.test(q)) return range(2);
  if (/\b(mai|tomorrow)\b/.test(q)) return range(1);
  if (/\b(hom nay|toi nay|today|tonight)\b/.test(q)) return range(0);
}
function price(input: string) {
  const raw = input
    .toLowerCase()
    .replace(/(\d)[.,](?=\d{3}\b)/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.");
  const match =
    raw.match(
      /\b(\d+(?:\.\d+)?)\s*(k|nghìn|nghin|ngàn|ngan|tr|triệu|trieu|million|vnd|đồng|dong|đ|₫)(?!\p{L})/u,
    ) ?? raw.match(/(?:vnd\s*|\b)(\d{4,})\b/);
  if (
    !match ||
    (!match[2] && /(?:19|20)\d\d/.test(match[1]) && match[1].length === 4)
  )
    return;
  const factor = /^(tr|million)/.test(match[2] ?? "")
    ? 1e6
    : /^(k|ng)/.test(match[2] ?? "")
      ? 1e3
      : 1;
  return (
    Math.floor(Number(match[1]) * factor) -
    Number(/\b(duoi|under|less than)\b/.test(normalizeWords(raw)))
  );
}
export function parseTurn(
  message: string,
  now: number,
  prior?: Conversation,
): Conversation {
  const q = normalizeWords(message);
  const reset =
    /\b(bat dau lai|tim moi|tim lai tu dau|lam lai tu dau|start over)\b/.test(
      q,
    );
  const prev = reset ? undefined : prior;
  // A compound province name is one mention, not a second, narrower city.
  const locationText = q.replace(/\bba ria vung tau\b/g, "bariavungtau");
  const mentioned = [
    ...new Set(
      [...aliases]
        .filter(([token]) =>
          (" " + locationText + " ").includes(" " + token + " "),
        )
        .map(([, city]) => (city === "Thừa Thiên Huế" ? "Huế" : city)),
    ),
  ];
  // Do not broaden a named locality just because its parent is also in the query.
  const found = mentioned.filter(
    (name) =>
      !mentioned.some(
        (child) =>
          name !== child &&
          matchesCatalogLocation(name, child, "VN") &&
          !matchesCatalogLocation(child, name, "VN"),
      ),
  );
  const category = themes.find(([test]) => test.test(q))?.[1];
  const tech = /\b(cong nghe|technology|tech)\b/.test(q);
  const absolute = calendarDays(message);
  const range = absolute ?? dates(q, now);
  const cap = price(message);
  const ordinal =
    (prev?.pending?.includes("selection")
      ? q.match(/^([1-5]|nhat|hai|ba|tu|nam)$/)?.[1]
      : undefined) ??
    q.match(
      /\b(?:thu |so |number |event |cai )([1-5]|nhat|hai|ba|tu|nam)\b/,
    )?.[1] ??
    q.match(/\b(first|second|third|fourth|fifth|dau tien)\b/)?.[1];
  const index = ordinal
    ? [
        "1 nhat first dau tien",
        "2 hai second",
        "3 ba third",
        "4 tu fourth",
        "5 nam fifth",
      ].findIndex((x) => x.includes(ordinal))
    : undefined;
  const group = q.match(
    /\b(\d+|mot|hai|ba|bon|nam|two|three|four|five) (nguoi|people|persons?|friends?)\b/,
  )?.[1];
  const people = group
    ? Number(group) ||
      (
        {
          mot: 1,
          hai: 2,
          ba: 3,
          bon: 4,
          nam: 5,
          two: 2,
          three: 3,
          four: 4,
          five: 5,
        } as Record<string, number>
      )[group]
    : (prev?.people ?? 1);
  const clearFree =
    /\b((bo|tat|go) (?:(?:bo )?loc |dieu kien |che do )?(mien phi|free)|remove free filter)\b/.test(
      q,
    );
  const free = !clearFree && /\b(mien phi|free+|0 ?d|0 dong)\b/.test(q),
    paid = /\b(co phi|tra phi|paid)\b/.test(q);
  const parking =
    /\b(gui xe|do xe|bai xe|parking)\b/.test(q) ||
    !!(prev?.parking && prev.pending?.length);
  const eventName = parking
    ? (parkingSubject(q, !!prev?.pending?.includes("event")) ?? prev?.eventName)
    : undefined;
  const venue = venueMention(q, parking);
  const moved = found.length && prev?.city && found[0] !== prev.city;
  const clearVenue = /bo (?:loc )?(?:dia diem|khu vuc)/.test(q);
  const near = venue ?? (moved || clearVenue ? undefined : prev?.near);
  const artist = artistMention(q);
  const clearAccess = /bo (?:loc )?xe lan|khong can xe lan/.test(q);
  const clearArtist = /bo (?:loc )?(nghe si|ca si)/.test(q);
  const clearTicket = /bo (?:loc )?(hang ve|loai ve)|moi hang ve/.test(q);
  const ticket = ticketMention(q);
  const switched =
    category && prev?.categories?.length && !prev.categories.includes(category);
  const clearDate = /bo (?:loc )?(ngay|thoi gian)|bat ky ngay/.test(q);
  const park = oceanPark(near ?? "");
  const compare = q.match(/\b(?:so sanh|compare)(?: (\d+))?\b/);
  const resetPrice =
    /\b(bo (?:gioi han (?:ngan sach|gia|chi phi)|(?:loc )?ngan sach|loc gia)|any budget)\b/.test(
      q,
    );
  // Clearing the only price restriction still removes free-only. When both
  // restrictions are active, clearing the numeric budget affects just that cap.
  const clearAdmission = resetPrice && prev?.maxBudget === undefined;
  const switchPrice =
    cap !== undefined &&
    /\b(doi sang ve|chuyen sang ve|switch to tickets)\b/.test(q);
  const clearCity = /toan quoc|nationwide/.test(q);
  const query: Conversation = {
    locale: prev?.locale ?? "vi",
    intent: "model",
    people,
    city: clearCity ? undefined : (found[0] ?? prev?.city),
    dateFrom: clearDate ? undefined : (range?.[0] ?? prev?.dateFrom),
    dateTo: clearDate ? undefined : (range?.[1] ?? prev?.dateTo),
    wheelchair: clearAccess
      ? undefined
      : /xe lan|wheelchair/.test(q) || prev?.wheelchair,
    evening: clearDate
      ? undefined
      : /toi nay|toi mai|tonight|evening/.test(q) || (!range && prev?.evening),
    categories: category ? [category] : tech ? undefined : prev?.categories,
    keyword: tech
      ? "công nghệ"
      : category || moved || venue
        ? undefined
        : prev?.keyword,
    artist: clearArtist
      ? undefined
      : (artist ?? (switched || tech ? undefined : prev?.artist)),
    ticketType: clearTicket
      ? undefined
      : (ticket ?? (switched || tech ? undefined : prev?.ticketType)),
    paidOnly: clearAdmission || free ? undefined : paid || prev?.paidOnly,
    freeOnly:
      clearFree || clearAdmission
        ? undefined
        : paid
          ? false
          : free
            ? true
            : switchPrice
              ? false
              : prev?.freeOnly,
    // A zero-price admission request is a filter, not a new spending limit.
    maxBudget: resetPrice
      ? undefined
      : free && cap === 0
        ? prev?.maxBudget
        : (cap ?? prev?.maxBudget),
    count: compare?.[1] ? Number(compare[1]) : undefined,
    index,
    near: clearCity ? undefined : near,
    eventName,
    parking,
    reset,
  };
  if (
    /\b(xoa|huy theo doi|them vao|dat ve|mua ve|buy|delete|unsubscribe|book tickets|save to|follow(?! up\b)|unfollow)\b/.test(
      q,
    )
  )
    query.intent = "blocked";
  else if (
    absolute === null ||
    found.length > 1 ||
    !people ||
    people > 50 ||
    /(?:^|\s)[−-]\s*\d/.test(message) ||
    (cap !== undefined && (cap < 0 || cap > 1e9)) ||
    (query.count !== undefined && (query.count < 2 || query.count > 5))
  )
    query.intent = "clarify";
  else if (parking || (park && !query.city) || reset) query.intent = "search";
  else if (compare) query.intent = "compare";
  else if (
    /lap ke hoach|lich trinh|di choi|itinerary|\bplan\b/.test(q) ||
    group
  )
    query.intent = "plan";
  else if (/bao nhieu ngay|may ngay|how many days|days until/.test(q))
    query.intent = "countdown";
  else if (
    ticket &&
    (index !== undefined ||
      /\b(su kien|concert|show|cai) (nay|do)\b|\bthi sao$/.test(q))
  )
    query.intent = ticket === "standing" ? "standing" : "detail";
  else if (index !== undefined || /dien o dau|su kien do|where is it/.test(q))
    query.intent = "detail";
  else if (/\bdung quay\b/.test(q) && !category && !found.length)
    query.intent = "standing";
  else if (
    (ticket || clearTicket) &&
    !category &&
    !found.length &&
    !venue &&
    !range &&
    !artist &&
    !tech &&
    !clearCity &&
    !clearVenue &&
    !clearDate &&
    !clearArtist
  )
    query.intent = "filterTickets";
  else if (
    clearFree ||
    clearAccess ||
    clearDate ||
    clearTicket ||
    clearArtist ||
    clearVenue ||
    artist ||
    ticket ||
    /xe lan|wheelchair/.test(q) ||
    found.length ||
    category ||
    tech ||
    free ||
    paid ||
    range ||
    venue ||
    resetPrice ||
    clearCity ||
    cap !== undefined
  )
    query.intent = "search";
  return query;
}
