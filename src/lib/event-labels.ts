import type { EventCategory, Locale } from "../contracts/eventlink.ts";
import { dateTime } from "./format.ts";

type Label = readonly [string, string];
const categories: Record<EventCategory, Label> = {
  education: ["Học tập", "Learning"],
  career: ["Việc làm", "Careers"],
  culture: ["Văn hóa", "Culture"],
  community: ["Cộng đồng", "Community"],
  concert: ["Âm nhạc", "Concert"],
  sports: ["Thể thao", "Sports"],
  exhibition: ["Triển lãm", "Exhibition"],
  esports: ["Thể thao điện tử", "Esports"],
  other: ["Khác", "Other"],
};

const claims: Record<string, Label> = {
  event_identity: ["Thông tin sự kiện", "Event details"],
  event_lifecycle: ["Tình trạng sự kiện", "Event status"],
  event_closed: ["Sự kiện đã kết thúc", "Event ended"],
  event_discovery: ["Thông tin tìm thấy", "Event listing"],
  discovery_listing: ["Lịch công bố", "Published schedule"],
  ticket_offer: ["Hạng vé và giá", "Ticket types and prices"],
  ticket_status: ["Tình trạng vé", "Ticket status"],
  ticket_sale_start: ["Thời điểm mở bán", "On-sale date"],
  registration_status: ["Tình trạng đăng ký", "Registration status"],
  registration_conditions: ["Điều kiện đăng ký", "Registration requirements"],
  free_admission: ["Thông tin miễn phí", "Free admission information"],
  location: ["Địa điểm", "Location"],
  organizer: ["Đơn vị tổ chức", "Organizer"],
  official_source: ["Nguồn chính thức", "Official source"],
  artist_names: ["Nghệ sĩ", "Artists"],
  accessibility: ["Khả năng tiếp cận", "Accessibility"],
  page_excerpt: ["Trích dẫn nguồn", "Source excerpt"],
};

export function categoryLabel(key: string, locale: Locale) {
  const label = Object.hasOwn(categories, key)
    ? categories[key as EventCategory]
    : categories.other;
  return label[locale === "vi" ? 0 : 1];
}

export function claimLabel(key: string, locale: Locale) {
  if (Object.hasOwn(claims, key)) return claims[key][locale === "vi" ? 0 : 1];
  return locale === "vi" ? "Thông tin từ nguồn" : "Source information";
}

// Only reformat known metadata fields. Never infer a timezone for a local timestamp.
export function sourceExcerpt(value: string, locale: Locale) {
  const vi = locale === "vi";
  return value
    .split(/;\s+(?=[\w.]+=)/)
    .map((part) => {
      const field = part.match(/^([\w.]+)=(.+)$/);
      if (!field) return part;
      const [, key, raw] = field;
      switch (key) {
        case "name":
          return raw;
        case "venue":
          return (vi ? "Địa điểm" : "Venue") + " · " + raw;
        case "performer.name":
        case "_embedded.attractions.name":
          return raw;
        case "startsAt":
        case "startDate":
        case "endsAt":
        case "endDate":
        case "Offer.availabilityStarts": {
          const label =
            key === "Offer.availabilityStarts"
              ? claims.ticket_sale_start[vi ? 0 : 1]
              : key.startsWith("start")
                ? vi
                  ? "Bắt đầu"
                  : "Starts"
                : vi
                  ? "Kết thúc"
                  : "Ends";
          const exact =
            /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw) &&
            Number.isFinite(Date.parse(raw));
          return (
            label + " · " + (exact ? dateTime(raw, locale) + " (UTC+7)" : raw)
          );
        }
        default:
          return part;
      }
    })
    .join("\n");
}
