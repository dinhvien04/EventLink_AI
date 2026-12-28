"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Accessibility,
  ArrowLeft,
  Bookmark,
  CalendarDays,
  Clock3,
  MapPin,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { API_PATHS, type VerifyTicketResponse } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { useCachedEvent } from "@/lib/event-cache";
import { apiRequest, jsonBody } from "@/lib/api";
import { isVerification, isWatchResponse } from "@/lib/validate";
import { dateTime, displayTicketStatus, safeUrl } from "@/lib/format";
import {
  Busy,
  DiscoverLink,
  Empty,
  ErrorNotice,
  OfferPrice,
  PageHeading,
  SourceLink,
  Sources,
  TicketBadge,
  Warnings,
} from "./common";
export function EventDetail({ id }: { id: string }) {
  const { locale, t } = useI18n();
  const event = useCachedEvent(id);
  const [selected, setSelected] = useState("");
  const [verification, setVerification] = useState<VerifyTicketResponse | null>(
    null,
  );
  const [verifyError, setVerifyError] = useState<unknown>(null);
  const [verifying, setVerifying] = useState(false);
  const [consent, setConsent] = useState(false);
  const [watching, setWatching] = useState(false);
  const [watchError, setWatchError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  if (!event)
    return (
      <>
        <PageHeading title={t("Chi tiết sự kiện", "Event details")} />
        <div className="panel">
          <Empty
            title={t(
              "Chưa có dữ liệu sự kiện trong phiên này",
              "No event data in this session",
            )}
            description={t(
              "Tìm sự kiện qua Discover hoặc AI Assistant trước khi mở chi tiết. Không tạo thông tin từ mã sự kiện.",
              "Find the event through Discover or AI Assistant first. Event details are never fabricated from an ID.",
            )}
            action={<DiscoverLink />}
          />
        </div>
      </>
    );
  const e = event;
  const selectedOffer = e.offers.find((o) => o.id === selected);
  const accessEvidence = e.evidence.filter(
    (source) =>
      e.accessibility.evidenceIds.includes(source.id) && safeUrl(source.url),
  );
  async function verify() {
    setVerifying(true);
    setVerifyError(null);
    setVerification(null);
    try {
      setVerification(
        await apiRequest(
          API_PATHS.verify,
          isVerification,
          jsonBody({
            eventId: e.id,
            officialUrl: e.officialUrl ?? undefined,
            offerId: selected || undefined,
          }),
        ),
      );
    } catch (err) {
      setVerifyError(err);
    } finally {
      setVerifying(false);
    }
  }
  async function watch() {
    if (!consent || watching) return;
    setWatching(true);
    setWatchError(null);
    try {
      const result = await apiRequest(
        API_PATHS.watchlist,
        isWatchResponse,
        jsonBody({ eventId: e.id, consent: true }),
      );
      setSaved(result.watch.enabled);
    } catch (err) {
      setWatchError(err);
    } finally {
      setWatching(false);
    }
  }
  return (
    <>
      <Link href="/" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        {t("Quay lại khám phá", "Back to Discover")}
      </Link>
      <section className="detail-hero">
        <span className="hero-pill">{e.category}</span>
        <PageHeading
          title={e.title}
          description={e.description || e.organizer || undefined}
        />
        <div className="detail-facts">
          <div>
            <CalendarDays aria-hidden="true" />
            <span>
              <small>{t("Thời gian", "Date & time")}</small>
              <strong>
                {dateTime(e.startsAt, locale, e.timezone ?? "Asia/Ho_Chi_Minh")}
              </strong>
              <small>
                {e.timezone ?? t("Múi giờ chưa rõ", "Timezone unknown")}
              </small>
            </span>
          </div>
          <div>
            <MapPin aria-hidden="true" />
            <span>
              <small>{t("Địa điểm", "Venue")}</small>
              <strong>
                {[e.venue, e.city, e.country].filter(Boolean).join(", ") ||
                  t("Chưa rõ", "Unknown")}
              </strong>
            </span>
          </div>
        </div>
        <div className="action-row">
          <SourceLink url={e.officialUrl}>
            {t("Website chính thức", "Official website")}
          </SourceLink>
          <Link
            className="button secondary"
            href={"/planner?eventId=" + encodeURIComponent(e.id)}
          >
            <Wallet size={18} aria-hidden="true" />
            {t("Lập ngân sách", "Plan budget")}
          </Link>
        </div>
      </section>
      <div className="notice neutral">
        <Clock3 size={20} aria-hidden="true" />
        <p>
          {t(
            "Đây là dữ liệu truy xuất trong phiên. Trạng thái có thể đã thay đổi; kiểm tra lại nguồn trước khi đi.",
            "This is a retrieved session snapshot. Status may have changed; recheck before traveling.",
          )}
        </p>
      </div>
      <div className="detail-grid">
        <div className="aside-stack">
          <section className="panel">
            <h2>{t("Vé và đăng ký", "Tickets & registration")}</h2>
            {e.offers.length === 0 ? (
              <p className="muted">
                {t(
                  "Chưa có thông tin loại vé hoặc chi phí. Không có nghĩa là miễn phí.",
                  "Ticket types or costs are unknown. This does not mean free.",
                )}
              </p>
            ) : (
              e.offers.map((o) => (
                <article className="offer-row" key={o.id}>
                  <div>
                    <strong>{o.category}</strong>
                    <p>
                      {o.seatingType === "standing"
                        ? t("Vé đứng", "Standing")
                        : o.seatingType === "seated"
                          ? t("Vé ngồi", "Seated")
                          : t("Kiểu chỗ chưa rõ", "Seating unknown")}
                    </p>
                    <strong>
                      <OfferPrice offer={o} />
                    </strong>
                  </div>
                  <div>
                    <TicketBadge
                      status={displayTicketStatus(
                        o.status,
                        o.checkedAt,
                        e.evidence,
                        o.evidenceIds,
                      )}
                    />
                    <small>
                      {t("Kiểm tra", "Checked")}:{" "}
                      {dateTime(o.checkedAt, locale)}
                    </small>
                    {o.explanation && <p>{o.explanation}</p>}
                    <SourceLink url={o.bookingUrl}>
                      {t("Link đăng ký", "Registration link")}
                    </SourceLink>
                    {o.evidenceIds.length > 0 && (
                      <Sources
                        evidence={e.evidence.filter((s) =>
                          o.evidenceIds.includes(s.id),
                        )}
                      />
                    )}
                  </div>
                </article>
              ))
            )}
            {e.registrationConditions && <p>{e.registrationConditions}</p>}
            <div className="verify-box">
              <h3>
                <ShieldCheck size={20} aria-hidden="true" />
                {t("Kiểm tra trạng thái vé", "Verify ticket status")}
              </h3>
              {e.offers.length > 0 && (
                <label className="field">
                  {t("Loại vé", "Ticket type")}
                  <select
                    value={selected}
                    onChange={(ev) => {
                      setSelected(ev.target.value);
                      setVerification(null);
                    }}
                  >
                    <option value="">
                      {t("Sự kiện chung", "General event")}
                    </option>
                    {e.offers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.category}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className="button primary"
                disabled={verifying}
                onClick={() => void verify()}
              >
                {verifying
                  ? t("Đang kiểm tra…", "Checking…")
                  : t("Xác minh lại", "Recheck status")}
              </button>
              {verifying && <Busy />}
              {Boolean(verifyError) && (
                <ErrorNotice
                  error={verifyError}
                  onRetry={() => void verify()}
                />
              )}{" "}
              {verification && (
                <div className="verification-result" role="status">
                  <strong>
                    {selectedOffer?.category ??
                      t("Sự kiện chung", "General event")}
                  </strong>
                  <TicketBadge
                    status={displayTicketStatus(
                      verification.status,
                      verification.checkedAt,
                      verification.evidence,
                    )}
                  />
                  <p>
                    {t("Kiểm tra", "Checked")}:{" "}
                    {dateTime(verification.checkedAt, locale)}
                  </p>
                  {verification.explanation && (
                    <p>{verification.explanation}</p>
                  )}
                  <Warnings warnings={verification.warnings} />
                  <Sources evidence={verification.evidence} />
                </div>
              )}
            </div>
          </section>
          <section className="panel">
            <h2>
              <Accessibility size={23} aria-hidden="true" />
              {t("Khả năng tiếp cận", "Accessibility")}
            </h2>
            {e.accessibility.status === "verified" &&
            accessEvidence.length &&
            e.accessibility.details ? (
              <>
                <p>{e.accessibility.details}</p>
                <Sources evidence={accessEvidence} />
              </>
            ) : (
              <div className="notice caution">
                {t(
                  "Chưa có đủ nguồn xác minh khả năng tiếp cận. Hãy hỏi đơn vị tổ chức trước khi đi.",
                  "Accessibility is not sufficiently verified. Contact the organizer before traveling.",
                )}
              </div>
            )}
          </section>
          <section className="panel">
            <Sources evidence={e.evidence} />
          </section>
        </div>
        <aside className="aside-stack">
          <div className="panel">
            <Bookmark className="accent-icon" aria-hidden="true" />
            <h3>{t("Theo dõi cơ hội", "Watch this opportunity")}</h3>
            <p className="muted">
              {t(
                "Lưu sự kiện và yêu cầu theo dõi thay đổi khi dịch vụ hỗ trợ.",
                "Save the event and request change monitoring when the service supports it.",
              )}
            </p>
            <label className="check-line">
              <input
                type="checkbox"
                checked={consent}
                onChange={(ev) => setConsent(ev.target.checked)}
              />
              <span>
                {t(
                  "Tôi đồng ý tạo theo dõi cho sự kiện này.",
                  "I consent to creating a watch for this event.",
                )}
              </span>
            </label>
            <button
              className="button primary"
              disabled={!consent || watching || saved}
              onClick={() => void watch()}
            >
              {watching
                ? t("Đang lưu…", "Saving…")
                : saved
                  ? t("Đã lưu theo dõi", "Watch saved")
                  : t("Bật theo dõi", "Create watch")}
            </button>
            {saved && (
              <p role="status">
                {t(
                  "Yêu cầu theo dõi được dịch vụ xác nhận; chưa xác nhận gửi thông báo.",
                  "The service confirmed the watch; notification delivery is not confirmed.",
                )}
              </p>
            )}
            {Boolean(watchError) && <ErrorNotice error={watchError} />}
            <Link href="/watchlist" className="text-button">
              {t("Xem danh sách theo dõi", "View watchlist")}
            </Link>
          </div>
          <div className="panel">
            <Wallet className="accent-icon" aria-hidden="true" />
            <h3>{t("Chuẩn bị chuyến đi", "Prepare your trip")}</h3>
            <p className="muted">
              {t(
                "Tính vé, đi lại và chi phí khác trước khi quyết định.",
                "Calculate tickets, travel and extras before deciding.",
              )}
            </p>
            <Link
              className="button secondary"
              href={"/planner?eventId=" + encodeURIComponent(e.id)}
            >
              {t("Mở Budget Planner", "Open Budget Planner")}
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
