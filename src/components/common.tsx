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
import { useI18n } from "@/i18n/locale";
import {
  dateTime,
  displayTicketStatus,
  money,
  safeUrl,
  ticketLabels,
} from "@/lib/format";
import { ApiRequestError } from "@/lib/api";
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
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  const code =
    error instanceof ApiRequestError ? error.code : "SERVICE_UNAVAILABLE";
  const detail =
    code === "RATE_LIMITED" || code === "QUOTA_EXCEEDED"
      ? t(
          "Dịch vụ đã đạt giới hạn. Vui lòng thử lại sau.",
          "The service has reached its limit. Please retry later.",
        )
      : code === "TIMEOUT"
        ? t(
            "Yêu cầu quá thời gian chờ. Vui lòng thử lại.",
            "The request timed out. Please retry.",
          )
        : code === "INVALID_RESPONSE"
          ? t(
              "Phản hồi chưa đúng hợp đồng dữ liệu. Không có kết quả nào được hiển thị.",
              "The response did not match the data contract. No results were displayed.",
            )
          : code === "UNAUTHORIZED" || code === "FORBIDDEN"
            ? t(
                "Phiên này không có quyền truy cập dữ liệu.",
                "This session cannot access the data.",
              )
            : t(
                "Dịch vụ backend chưa sẵn sàng hoặc tạm thời gián đoạn. Không có dữ liệu giả thay thế.",
                "The backend is not ready or temporarily unavailable. No mock results are substituted.",
              );
  return (
    <div className="notice error" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div>
        <strong>
          {t("Chưa thể hoàn tất", "Could not complete the request")}
        </strong>
        <p>{detail}</p>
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
  return warnings.length > 0 ? (
    <div className="notice caution" role="status">
      <AlertCircle size={19} aria-hidden="true" />
      <ul>
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  ) : null;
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
              <p>{e.claim}</p>
              {e.excerpt && <blockquote>{e.excerpt}</blockquote>}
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
export function EventCard({ event }: { event: Event }) {
  const { locale, t } = useI18n();
  const offer = event.offers[0];
  return (
    <article className="event-card">
      <div className="event-top">
        <span className="event-category">{event.category}</span>
        {offer ? (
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
      <h3>
        <Link href={"/events/" + encodeURIComponent(event.id)}>
          {event.title}
        </Link>
      </h3>
      <div className="event-meta">
        <span>
          <CalendarDays size={16} aria-hidden="true" />{" "}
          {dateTime(
            event.startsAt,
            locale,
            event.timezone ?? "Asia/Ho_Chi_Minh",
          )}
          {event.timezone && <small> · {event.timezone}</small>}
        </span>
        <span>
          <MapPin size={16} aria-hidden="true" />{" "}
          {[event.venue, event.city].filter(Boolean).join(", ") ||
            t("Chưa rõ địa điểm", "Venue unknown")}
        </span>
        <span>
          <Accessibility size={16} aria-hidden="true" />{" "}
          {event.accessibility.status === "verified" &&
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
            {offer ? <OfferPrice offer={offer} /> : t("Chưa rõ", "Unknown")}
          </strong>
        </div>
        <Link
          className="button secondary small"
          href={"/events/" + encodeURIComponent(event.id)}
        >
          {t("Chi tiết", "Details")}{" "}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <small className="event-freshness">
        <Clock3 size={13} aria-hidden="true" />{" "}
        {t("Kiểm tra vé", "Ticket checked")}:{" "}
        {dateTime(offer?.checkedAt, locale)} · {event.evidence.length}{" "}
        {t("nguồn", "sources")}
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
