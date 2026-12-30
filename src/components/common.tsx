"use client";
import {
  AlertCircle,
  Clock3,
  ArrowUpRight,
  CalendarDays,
  MapPin,
  ShieldCheck,
  Accessibility,
  CircleDollarSign,
  SearchX,
  LoaderCircle,
  Bookmark,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import Image from "next/image";
import { eventArtwork } from "@/lib/event-artwork";
import { categoryLabel, claimLabel, sourceExcerpt } from "@/lib/event-labels";
import { useI18n } from "@/i18n/locale";
import {
  dateTime,
  displayTicketStatus,
  money,
  safeUrl,
  ticketLabels,
} from "@/lib/format";
import { ApiRequestError } from "@/lib/api";
import { catalogPersistence } from "@/lib/persistence";
import { DiscoverySource } from "./discovery-controls";
import type {
  Evidence,
  Event,
  TicketStatus,
  TicketOffer,
  EvidenceBasis,
} from "@/contracts/eventlink";
export function PageHeading({
  label,
  title,
  description,
  action,
}: {
  label?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {label && <div className="eyebrow">{label}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function EventSkeleton({ label, variant = "list" }: {
  label: string;
  variant?: "list" | "detail" | "more";
}) {
  return (
    <div className={"event-loading " + variant} role="status">
      <span>{label}</span>
      {Array.from({ length: variant === "list" ? 3 : 1 }, (_, index) => (
        <div aria-hidden="true" key={index}><i /><i /><i /></div>
      ))}
    </div>
  );
}

export function Busy({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="state-box" role="status" aria-live="polite">
      <LoaderCircle className="spinner" size={26} aria-hidden="true" />
      <h3>{label ?? t("Đang tải…", "Loading…")}</h3>
      <p>
        {t(
          "Vui lòng chờ dữ liệu từ dịch vụ.",
          "Waiting for the service to respond.",
        )}
      </p>
    </div>
  );
}
export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="state-box">
      <SearchX size={30} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function ErrorNotice({
  error,
  onRetry,
  context,
}: {
  error: unknown;
  onRetry?: () => void;
  context?: "event" | "assistant" | "search" | "verification";
}) {
  const { t } = useI18n();
  const code =
    error instanceof ApiRequestError ? error.code : "SERVICE_UNAVAILABLE";
  const status = error instanceof ApiRequestError ? error.status : 0;
  const assistantUnavailable = context === "assistant" &&
    (status === 503 || code === "SERVICE_UNAVAILABLE" || code === "AI_DISABLED");
  let detail = t(
    "Dịch vụ backend chưa sẵn sàng hoặc tạm thời gián đoạn. Không có dữ liệu giả thay thế.",
    "The backend is not ready or temporarily unavailable. No mock results are substituted.",
  );
  if (code === "RATE_LIMITED" || code === "QUOTA_EXCEEDED" || status === 429)
    detail = t(
      "Dịch vụ đã đạt giới hạn. Vui lòng thử lại sau.",
      "The service has reached its limit. Please retry later.",
    );
  else if (context === "verification" && (status === 400 || code === "BAD_REQUEST"))
    detail = t(
      "Tham chiếu vé không hợp lệ. Hãy đối chiếu thông tin với đơn vị tổ chức.",
      "Invalid ticket reference. Check the details with the organizer.",
    );
  else if (context === "verification" && (status === 503 || code === "SERVICE_UNAVAILABLE"))
    detail = t(
      "Dịch vụ xác minh vé đang gián đoạn. Hãy kiểm tra với đơn vị tổ chức trước khi mua.",
      "Ticket verification is temporarily unavailable. Check with the organizer before buying.",
    );
  else if (context === "search" && (status === 503 || code === "SERVICE_UNAVAILABLE"))
    detail = t("Dịch vụ tìm kiếm đang gián đoạn. Chưa thể xác minh sự kiện; vui lòng thử lại sau.",
      "Search is temporarily unavailable. Events could not be verified; please try again later.");
  else if (code === "WORKSPACE_INTERRUPTED")
    detail = t(
      "Yêu cầu đã dừng để xử lý xóa không gian làm việc. Thử lại nếu việc xóa chưa hoàn tất.",
      "The request was stopped for workspace erasure. Retry if erasure did not complete.",
    );
  else if (code === "TIMEOUT" || status === 504)
    detail = t(
      "Yêu cầu quá thời gian chờ. Vui lòng thử lại.",
      "The request timed out. Please retry.",
    );
  else if (code === "INVALID_RESPONSE")
    detail = t(
      "Phản hồi chưa đúng hợp đồng dữ liệu. Không sử dụng phản hồi này.",
      "The response did not match the data contract. This response is not used.",
    );
  else if (
    context === "event" &&
    (code === "NOT_FOUND" || code === "EVENT_NOT_FOUND")
  )
    detail = t(
      "Không tìm thấy sự kiện trong danh mục máy chủ.",
      "Event not found in the server catalog.",
    );
  else if (context === "event" && (code === "BAD_REQUEST" || status === 400))
    detail = t("Mã sự kiện không hợp lệ.", "Invalid event ID.");
  else if (code === "CONSENT_REQUIRED")
    detail = t(
      "Cần sự đồng ý của bạn để tiếp tục.",
      "Your consent is required to continue.",
    );
  else if (
    code === "UNAUTHORIZED" ||
    code === "FORBIDDEN" ||
    status === 401 ||
    status === 403
  )
    detail = t(
      "Phiên này không có quyền truy cập dữ liệu.",
      "This session cannot access the data.",
    );
  else if (assistantUnavailable)
    detail = t(
      "AI chưa được bật hoặc dịch vụ suy luận tạm thời không khả dụng. Không tạo câu trả lời giả.",
      "AI is disabled or the inference service is temporarily unavailable. No fabricated answer is shown.",
    );
  return (
    <div className="notice error" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div>
        <strong>
          {t("Chưa thể hoàn tất", "Could not complete the request")}
        </strong>
        <p>{detail}</p>
        {assistantUnavailable && (
          <Link href="/" className="button small secondary">
            <ArrowUpRight aria-hidden="true" size={16} />
            {t("Tìm sự kiện trực tiếp", "Search events directly")}
          </Link>
        )}
        {onRetry && (
          <button
            type="button"
            className="button small secondary"
            onClick={onRetry}
          >
            {t("Thử lại", "Retry")}
          </button>
        )}
      </div>
    </div>
  );
}
export function Warnings({ warnings }: { warnings: string[] }) {
  const { t } = useI18n();
  const translations: Record<string, string> = {
    NO_VERIFIABLE_EVENT_FOUND: t("Chưa có sự kiện nào đủ bằng chứng để hiển thị. Điều này không có nghĩa là không có sự kiện.", "No event had enough evidence to display. This does not mean there are no events."),
    SOURCE_READ_LIMIT: t("Đã đạt giới hạn đọc trang web của lần tìm kiếm này, không phải hết quota API.", "This search reached its webpage read limit, not its API credit limit."),
    DISCOVERY_LISTING_UNVERIFIED: t("Có sự kiện được đăng trong lịch công khai nhưng chưa đọc được trang chi tiết; tình trạng vé chưa xác minh.", "Some events are published in listings but their detail pages are unverified; ticket status is unknown."),
    DISCOVERY_LEADS_UNVERIFIED: t("Có liên kết tìm kiếm chưa xác minh. Không coi đây là bằng chứng về tình trạng vé.", "Unverified search links are available below; they do not prove ticket status."),
    SEARCH_NO_RESULTS: t("Nguồn tìm kiếm chưa trả về kết quả phù hợp.", "Search returned no matching leads."),
    OFFICIAL_SOURCE_UNVERIFIED: t("Nguồn tổ chức chưa được xác nhận; hãy kiểm tra trước khi mua vé.", "Organizer source is not confirmed; check before buying tickets."),
    EVENT_TIME_UNVERIFIED: t("Giờ diễn ra chưa được xác minh.", "Event time is not verified."),
    STALE_SOURCE: t("Thông tin nguồn có thể đã cũ.", "Source information may be stale."),
    ACCESSIBILITY_NOT_VERIFIED: t("Thông tin hỗ trợ tiếp cận chưa được xác minh.", "Accessibility information is not verified."),
    CONCERT_IDENTITY_CONFLICT: t("Một số nguồn có thông tin sự kiện mâu thuẫn nên chưa được hiển thị.", "Conflicting event identities were withheld."),
    CONFLICTING_SOURCE: t("Các nguồn có thông tin vé mâu thuẫn; hãy kiểm tra lại.", "Ticket sources conflict; please recheck."),
    CATALOG_SNAPSHOT: t("Kết quả từ danh mục đã lưu; tình trạng vé hiện tại chưa xác minh.", "Saved catalog results; current ticket availability is not verified."),
    CATALOG_EMPTY: t("Chưa có sự kiện phù hợp trong danh mục đã kiểm duyệt.", "No matching event in the reviewed catalog."),
    CATALOG_PROVIDER_UNAVAILABLE: t("Tìm kiếm trực tuyến đang gián đoạn hoặc hết hạn mức. Danh mục lưu sẵn vẫn khả dụng.", "Live search is unavailable or at its limit. The saved catalog remains available."),
    CATALOG_ACCESSIBILITY_UNCONFIRMED: t("Thông tin tiếp cận trong danh mục chưa được kiểm tra trực tiếp.", "Catalog accessibility information has not been checked live."),
    CATALOG_PERSISTENCE_INCOMPLETE: t(
      "Một số sự kiện chưa được xác nhận lưu vào danh mục máy chủ. Hãy mở chi tiết để kiểm tra trước khi theo dõi.",
      "Some events are not confirmed in the server catalog. Open their details to check before creating a watch.",
    ),
    ASSISTANT_DEADLINE_REACHED: t(
      "Kết quả một phần do giới hạn thời gian.",
      "Partial results due to the time limit.",
    ),
    TIMEOUT: t(
      "Một phần dữ liệu chưa trả về đúng hạn.",
      "Some data did not arrive in time.",
    ),
    RATE_LIMITED: t(
      "Một phần dịch vụ đang bị giới hạn lượt gọi.",
      "Some services are rate limited.",
    ),
  };
  const safeWarnings = [...new Set(warnings.map(w => Object.hasOwn(translations,w) ? translations[w] :
    /(?:_QUOTA|_RATE_LIMIT)$/.test(w) ? t("Một nguồn tìm kiếm đã đạt giới hạn lượt gọi.", "A search source has reached its usage limit.") :
    /(?:_UNAVAILABLE|_AUTHENTICATION|_ACCESS_DENIED|_INVALID_REQUEST|_INVALID_RESPONSE)$/.test(w) ?
      t("Một nguồn dữ liệu tạm thời không truy cập được.", "A data source is temporarily unavailable.") :
    /(?:_TIMEOUT|REQUEST_TIMEOUT)$/.test(w) ? t("Một phần dữ liệu chưa trả về đúng hạn.", "Some data did not arrive in time.") :
      t("Một phần thông tin chưa được xác minh đầy đủ.", "Some information could not be fully verified.")
  ))];
  return safeWarnings.length > 0 ? (
    <div className="notice caution" role="status">
      <AlertCircle size={19} aria-hidden="true" />
      <ul>
        {safeWarnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </div>
  ) : null;
}
export function PersistenceBadge({
  id,
  persistedEventIds,
}: {
  id: string;
  persistedEventIds?: string[];
}) {
  const { t } = useI18n();
  const state = catalogPersistence(id, persistedEventIds);
  return (
    <small className="persistence-label">
      {state === "confirmed"
        ? t("Đã xác nhận trong danh mục máy chủ", "Catalog confirmed")
        : state === "unconfirmed"
          ? t("Chưa xác nhận lưu danh mục", "Catalog not confirmed")
          : t("Chưa rõ trạng thái lưu danh mục", "Catalog persistence unknown")}
    </small>
  );
}
export function TicketBadge({ status }: { status: TicketStatus }) {
  const { locale } = useI18n();
  return (
    <span className={"status-badge ticket-" + status.toLowerCase()}>
      {ticketLabels[status]?.[locale === "vi" ? 0 : 1] ??
        ticketLabels.UNKNOWN[locale === "vi" ? 0 : 1]}
    </span>
  );
}
export function BasisBadge({ basis }: { basis: EvidenceBasis | string }) {
  const { t } = useI18n();
  return (
    <span className={"status-badge basis-" + basis}>
      {basis === "verified"
        ? t("Đã xác minh", "Verified")
        : basis === "estimated"
          ? t("Ước tính", "Estimated")
          : basis === "user_recorded"
            ? t("Người dùng nhập", "User recorded")
            : t("Chưa rõ", "Unknown")}
    </span>
  );
}
export function SourceLink({
  url,
  children,
}: {
  url: unknown;
  children: ReactNode;
}) {
  const safe = safeUrl(url);
  return safe ? (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="source-link"
    >
      {children}
      <ArrowUpRight size={15} aria-hidden="true" />
    </a>
  ) : null;
}
export function Sources({ evidence }: { evidence: Evidence[] }) {
  const { locale, t } = useI18n();
  return (
    <section className="sources">
      <h3 className="section-mini">
        <ShieldCheck size={20} aria-hidden="true" />
        {t("Nguồn xác minh", "Verification sources")}
      </h3>
      {evidence.length === 0 ? (
        <p className="muted">
          {t("Chưa có nguồn xác minh.", "No verification sources yet.")}
        </p>
      ) : (
        <div className="source-list">
          {[...new Map(evidence.map((e) => [e.id, e])).values()].map((e) => (
            <article className="source-card" key={e.id}>
              <div className="source-title">
                <strong>{e.title || t("Nguồn", "Source")}</strong>
                <SourceLink url={e.url}>
                  {t("Mở nguồn", "Open source")}
                </SourceLink>
              </div>
              <span className="source-kind">
                {e.sourceType === "official_organizer"
                  ? t("Đơn vị tổ chức", "Official organizer")
                  : e.sourceType === "authorized_seller"
                    ? t("Đơn vị bán vé được phép", "Authorized seller")
                    : e.sourceType === "secondary"
                      ? t("Nguồn thứ cấp", "Secondary source")
                      : t("Loại nguồn chưa rõ", "Unknown source type")}
              </span>
              <p>{claimLabel(e.claim, locale)}</p>
              {e.excerpt && <blockquote>{sourceExcerpt(e.excerpt, locale)}</blockquote>}
              {e.limitations && <p className="muted">{e.limitations}</p>}
              <small>
                <Clock3 size={13} aria-hidden="true" />{" "}
                {t("Truy xuất", "Retrieved")}: {dateTime(e.retrievedAt, locale)}
              </small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
export function OfferPrice({ offer }: { offer: TicketOffer }) {
  const { locale, t } = useI18n();
  const min = offer.priceMin,
    max = offer.priceMax;
  return (
    <>
      {min === null || !offer.currency
        ? t("Chưa rõ giá", "Price unknown")
        : min === 0 && max === 0
          ? t("Miễn phí", "Free")
          : max === null
            ? t("Từ ", "From ") + money(min, offer.currency, locale)
            : max !== min
              ? money(min, offer.currency, locale) +
                " – " +
                money(max, offer.currency, locale)
              : money(min, offer.currency, locale)}
    </>
  );
}
export function EventCard({
  event,
  persistedEventIds,
  stale = false,
  discovery,
}: {
  event: Event;
  persistedEventIds?: string[];
  stale?: boolean;
  discovery?: { now: number; offer?: TicketOffer };
}) {
  const { locale, t, lowData } = useI18n();
  const offer = discovery ? discovery.offer : event.offers[0];
  return (
    <article className="event-card">
      {!lowData && <div className="event-cover"><Image unoptimized src={eventArtwork(event)} alt="" width={520} height={230} /><small>{t("Ảnh minh họa","Illustration")}</small></div>}
      <div className="event-top">
        <span className="event-category">{categoryLabel(event.category, locale)}</span>
        {offer && !stale ? (
          <TicketBadge
            status={displayTicketStatus(
              offer.status,
              offer.checkedAt,
              event.evidence,
              offer.evidenceIds,
            )}
          />
        ) : (
          <TicketBadge status="UNKNOWN" />
        )}
      </div>
      {!discovery && !event.officialUrl && <small className="source-kind">{event.evidence.some(e=>e.sourceType==="secondary"&&e.claim==="event_identity") ? t("Lịch từ báo chí · chưa xác nhận vé", "Reported schedule · tickets unconfirmed") : event.evidence.some(e=>e.claim==="discovery_listing") ? t("Lịch đăng công khai · chưa xác minh", "Published listing · unverified") : t("Nguồn sự kiện chưa xác minh", "Event source unverified")}</small>}
      <h3>
        <Link href={"/events/" + encodeURIComponent(event.id) + (discovery ? "?from=discover" : "")}>
          {event.title}
        </Link>
      </h3>
      <div className="event-meta">
        <span>
          <CalendarDays size={16} aria-hidden="true" />{" "}
          {dateTime(event.startsAt, locale)}
          {event.startsAt && <small> · UTC+7</small>}
        </span>
        <span>
          <MapPin size={16} aria-hidden="true" />{" "}
          {[event.venue, event.city].filter(Boolean).join(", ") ||
            t("Chưa rõ địa điểm", "Venue unknown")}
        </span>
        <span>
          <Accessibility size={16} aria-hidden="true" />{" "}
          {!stale &&
          event.accessibility.status === "verified" &&
          event.evidence.some(
            (e) =>
              event.accessibility.evidenceIds.includes(e.id) && safeUrl(e.url),
          )
            ? t("Có nguồn thông tin tiếp cận", "Sourced accessibility info")
            : t("Tiếp cận: chưa xác minh", "Accessibility: unverified")}
        </span>
      </div>
      <div className="event-bottom">
        <div>
          <div className="muted small-text">
            <CircleDollarSign size={14} aria-hidden="true" />{" "}
            {t("Giá vé", "Ticket price")}
          </div>
          <strong>
            {offer && !stale ? (
              <OfferPrice offer={offer} />
            ) : (
              t("Chưa rõ", "Unknown")
            )}
          </strong>
        </div>
        <Link
          className="button secondary small"
          href={"/events/" + encodeURIComponent(event.id) + (discovery ? "?from=discover" : "")}
        >
          {t("Chi tiết", "Details")}{" "}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {discovery && <DiscoverySource event={event} now={discovery.now} stale={stale} />}
      <PersistenceBadge id={event.id} persistedEventIds={persistedEventIds} />
      <small className="event-freshness">
        <Clock3 size={13} aria-hidden="true" />{" "}
        {t("Kiểm tra vé", "Ticket checked")}:{" "}
        {dateTime(offer?.checkedAt, locale)} · {event.evidence.length}{" "}
        {t("nguồn", "sources")}
        {discovery && event.offers.length > 1 && <> · {event.offers.length} {t("hạng vé", "ticket categories")}</>}
      </small>
    </article>
  );
}
export function DiscoverLink() {
  const { t } = useI18n();
  return (
    <Link className="button primary" href="/">
      {t("Khám phá sự kiện", "Discover events")}{" "}
      <ArrowUpRight size={16} aria-hidden="true" />
    </Link>
  );
}
export function WatchLink() {
  const { t } = useI18n();
  return (
    <Link className="button secondary small" href="/watchlist">
      <Bookmark size={16} aria-hidden="true" />
      {t("Watchlist", "Watchlist")}
    </Link>
  );
}
