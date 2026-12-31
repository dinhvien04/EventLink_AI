"use client";
import { eventOrigin } from "@/lib/list-return";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { eventArtwork } from "@/lib/event-artwork";
import { PassActions, TicketStub } from "./event-pass";
import styles from "./event-pass.module.css";
import { useEffect, useState } from "react";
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
import {
  API_PATHS,
  eventDetailPath,
  type Event,
  type VerifyTicketResponse,
} from "@/contracts/eventlink";
import { categoryLabel } from "@/lib/event-labels";
import { useI18n } from "@/i18n/locale";
import { cacheEvents, useCachedEvent } from "@/lib/event-cache";
import { ApiRequestError, apiRequest, jsonBody } from "@/lib/api";
import {
  isEventDetailFor,
  isVerification,
  isWatchResponse,
} from "@/lib/validate";
import { dateTime, displayTicketStatus, safeUrl } from "@/lib/format";
import {
  currentConcertStatus,
  officialConcertUrl,
  officialSellerUrl,
} from "@/lib/concerts";
import { Venue } from "./map/venue";
import { RelatedEvents } from "./related-events";
import { discoveryOffers, latestSource } from "@/lib/discovery";
import { scheduleState } from "@/lib/event-map";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { calendarTime } from "@/lib/concert-calendar";
import { ConcertCalendarAction } from "./concert-calendar-action";
import { ConcertHistoryView } from "./concert-history";
import {
  Busy,
  EventSkeleton,
  ErrorNotice,
  OfferPrice,
  PageHeading,
  SourceLink,
  Sources,
  TicketBadge,
  Warnings,
} from "./common";
export function EventDetail({ id }: { id: string }) {
  const { locale, t, lowData } = useI18n();
  const now = useConcertClock();
  const fromDiscover = useSearchParams().get("from") === "discover";
  const router = useRouter();
  const [origin] = useState(() => eventOrigin(id));
  const cached = useCachedEvent(id);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState<
    | { status: "loading" }
    | { status: "success"; event: Event }
    | { status: "error"; error: unknown }
  >({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(eventDetailPath(id), isEventDetailFor(id), {
      signal: controller.signal,
    })
      .then(({ event }) => {
        if (!controller.signal.aborted) {
          cacheEvents([event]);
          setDetail({ status: "success", event });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDetail({ status: "error", error });
      });
    return () => controller.abort();
  }, [id, attempt]);
  const confirmed = detail.status === "success";
  const event = confirmed ? detail.event : cached;
  function retry() {
    setDetail({ status: "loading" });
    setAttempt((n) => n + 1);
  }

  const [selected, setSelected] = useState("");
  // Keep each offer's outcome separate, including its retry limit.
  const [checks, setChecks] = useState(
    new Map<
      string,
      {
        result?: VerifyTicketResponse;
        error?: unknown;
        retried: boolean;
      }
    >(),
  );
  const check = checks.get(selected);
  const verification = check?.result;
  const verifyError = check?.error;
  const canRetry =
    !check?.retried &&
    verifyError instanceof ApiRequestError &&
    (verifyError.status === 503 ||
      verifyError.status === 504 ||
      verifyError.status === 0);
  const [verifying, setVerifying] = useState(false);
  const [consent, setConsent] = useState(false);
  const [watching, setWatching] = useState(false);
  const [watchError, setWatchError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const destination = origin ?? (event?.category === "concert" && !fromDiscover ? "/concerts" : "/");
  const backLink = (
    <Link
      className="back-link"
      href={destination}
      onNavigate={(navigation) => {
        if (!origin) return;
        navigation.preventDefault();
        router.back();
      }}
    >
      <ArrowLeft size={16} aria-hidden="true" />
      {destination === "/map"
        ? t("Quay lại bản đồ", "Back to map")
        : destination === "/concerts/calendar"
        ? t("Quay lại lịch concert", "Back to concert calendar")
        : destination === "/concerts"
          ? t("Quay lại Concert Hub", "Back to Concert Hub")
          : t("Quay lại khám phá", "Back to Discover")}
    </Link>
  );
  if (!event)
    return (
      <>
        <PageHeading title={t("Chi tiết sự kiện", "Event details")} />
        <div className="panel">
          {detail.status === "error" ? (
            <>
              <ErrorNotice
                context="event"
                error={detail.error}
                onRetry={retry}
              />
              {backLink}
            </>
          ) : (
            <>
              {backLink}
              <EventSkeleton variant="detail"
                label={t("Đang tải chi tiết sự kiện…", "Loading event details…")} />
            </>
          )}
        </div>
      </>
    );
  const e = event;
  const concert = e.category === "concert";
  const lifecycle = confirmed ? scheduleState(e, observationClock(now)) : null;
  const active = confirmed && !lifecycle;
  const notice = {
    ended: t("Sự kiện đã kết thúc.", "This event has ended."),
    past: t("Đã qua ngày tổ chức. Chưa rõ giờ kết thúc.", "The scheduled date has passed. End time unknown."),
    cancelled: t("Sự kiện đã bị hủy.", "This event has been cancelled."),
    postponed: t("Sự kiện đã hoãn. Hãy kiểm tra lịch mới tại nguồn.", "This event is postponed. Check the source for updates."),
  };
  const calendar = active && calendarTime(
    { event: e, lastSyncedAt: null }, "performance", now,
  );
  const selectedOffer = e.offers.find((o) => o.id === selected);
  const preview = selectedOffer ?? (e.offers.length === 1 ? e.offers[0] : undefined);
  const offers = discoveryOffers(e, now, !active, observationClock(now));
  const passOffer = offers.find((o) => o.id === preview?.id);
  const source = confirmed && latestSource(e, observationClock(now));
  // Keep the full event name intact for search and assistive technology.
  const splitAt = e.title.lastIndexOf(" ", Math.ceil(e.title.length * 0.66));
  const accessEvidence = e.evidence.filter(
    (source) =>
      e.accessibility.evidenceIds.includes(source.id) && safeUrl(source.url),
  );
  const scheduleUrl = e.evidence.find(
    (source) => source.claim === "event_identity" && safeUrl(source.url),
  )?.url;
  const unavailable =
    verification?.status === "UNKNOWN" &&
    verification.warnings.includes("TICKET_VERIFICATION_UNAVAILABLE");
  async function verify() {
    if (
      !active ||
      verifying ||
      (verifyError && !canRetry) ||
      verification?.status === "UNKNOWN"
    )
      return;
    setVerifying(true);

    try {
      const result = await apiRequest(
        API_PATHS.verify,
        isVerification,
        jsonBody({
          eventId: e.id,
          officialUrl: e.officialUrl ?? undefined,
          offerId: selected || undefined,
        }),
      );
      if (
        concert &&
        selected &&
        result.status !== "UNKNOWN" &&
        result.offerId !== selected
      )
        throw new ApiRequestError("INVALID_RESPONSE", 200);
      setChecks((prev) =>
        new Map(prev).set(selected, { result, retried: !!check }),
      );
    } catch (err) {
      setChecks((prev) =>
        new Map(prev).set(selected, { error: err, retried: !!check }),
      );
    } finally {
      setVerifying(false);
    }
  }
  async function watch() {
    if (!active || !consent || watching || saved) return;
    setWatching(true);
    setWatchError(null);
    try {
      const result = await apiRequest(
        API_PATHS.watchlist,
        isWatchResponse,
        jsonBody({ eventId: e.id, consent: true }),
      );
      if (result.watch.eventId !== e.id || !result.watch.enabled)
        throw new ApiRequestError("INVALID_RESPONSE", 200);
      setSaved(true);
    } catch (err) {
      setWatchError(err);
    } finally {
      setWatching(false);
    }
  }
  return (
    <>
      {!confirmed && (
        <div className="notice caution" role="status">
          <Clock3 size={20} aria-hidden="true" />
          <p>
            {t(
              "Bản lưu cũ trong phiên, chưa được máy chủ xác nhận. Giá, trạng thái vé và khả năng tiếp cận hiện chưa rõ; không thể bật theo dõi hoặc xác minh từ bản lưu này.",
              "Stale session snapshot, not confirmed by the server. Current prices, ticket status and accessibility are unknown; watch creation and rechecking are unavailable from this snapshot.",
            )}
          </p>
        </div>
      )}
      {detail.status === "error" && (
        <ErrorNotice context="event" error={detail.error} onRetry={retry} />
      )}
      {detail.status === "loading" && (
        <p role="status" className="muted">
          {t("Đang tải chi tiết sự kiện…", "Loading event details…")}
        </p>
      )}
      <section className={`detail-hero ${styles.hero}`} aria-labelledby="event-name">
        {!lowData && (
          <div className={styles.wall}>
            <Image fill unoptimized loading="eager" data-detail-art src={eventArtwork(e)} alt="" />
          </div>
        )}
        <div className={styles.tools}>
          {backLink}
          {confirmed && <PassActions event={e} offer={passOffer} viewOnly={!active} />}
        </div>
        <div className={styles.caption}>
          <span className={styles.kind}>{categoryLabel(e.category, locale)}</span>
          <h1 id="event-name" className={e.title.length > 43 ? styles.long : undefined}>
            {splitAt > 0 ? (
              <>{e.title.slice(0, splitAt)}{" "}<em>{e.title.slice(splitAt + 1)}</em></>
            ) : e.title}
          </h1>
        </div>
        <div className="detail-facts">
          <div>
            <CalendarDays aria-hidden="true" />
            <span>
              <small>{t("Thời gian", "Date & time")}</small>
              <strong>{dateTime(e.startsAt, locale)}</strong>
              <small>{t("Giờ Việt Nam", "Vietnam time")} (UTC+7)</small>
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
          <SourceLink
            url={active && safeUrl(e.officialUrl)?.startsWith("https://") ? officialConcertUrl(e, now) : null}
          >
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
        {!lowData && <small className={styles.credit}>{t("Ảnh minh họa", "Illustrative artwork")}</small>}
      </section>
      {lifecycle && <p className="notice caution" role="status">{notice[lifecycle]}</p>}
      {active && <TicketStub event={e} offer={passOffer} />}
      <div className="notice neutral">
        <Clock3 size={20} aria-hidden="true" />
        <p>
          {confirmed
            ? t(
                "Đã xác nhận trong danh mục máy chủ. Dữ liệu là quan sát tại thời điểm kiểm tra, không phải tồn vé thời gian thực.",
                "Catalog confirmed. Data reflects the recorded check, not real-time ticket inventory.",
              )
            : t(
                "Thông tin thời gian, địa điểm và nguồn bên dưới chỉ là tham chiếu lịch sử.",
                "Dates, locations and sources below are historical references only.",
              )}
        </p>
      </div>
      <div className={`detail-grid ${styles.details}`}>
        <div className="aside-stack">
          {confirmed && (
            <section className="panel run-sheet">
              <h2>{t("Lịch trình", "Schedule")} · UTC+7</h2>
              <dl>
                <div><dt>{t("Bắt đầu", "Start")}</dt><dd>{dateTime(e.startsAt, locale)}</dd></div>
                <div><dt>{t("Kết thúc", "End")}</dt><dd>{dateTime(e.endsAt, locale)}</dd></div>
              </dl>
              {source && <small>{t("Lần đọc nguồn gần nhất", "Last source check")} · {dateTime(source.retrievedAt, locale)}</small>}
            </section>
          )}
          {(e.description || e.organizer || calendar) && (
            <section className={`panel ${styles.about}`}>
              <h2>{t("Về sự kiện", "About the event")}</h2>
              {e.description && <p>{e.description}</p>}
              {e.organizer && <p><b>{t("Đơn vị tổ chức", "Organizer")}</b> · {e.organizer}</p>}
              {calendar && (
                <ConcertCalendarAction
                  item={{ event: e, lastSyncedAt: null }}
                  kind="performance"
                  now={now}
                />
              )}
            </section>
          )}
          {!lifecycle && <section className="panel">
            <h2>{t("Vé và đăng ký", "Tickets & registration")}</h2>
            {e.offers.length === 0 ? (
              <p className="muted">
                {t(
                  "Chưa có thông tin loại vé hoặc chi phí. Không có nghĩa là miễn phí.",
                  "Ticket types or costs are unknown. This does not mean free.",
                )}
              </p>
            ) : (
              <table className="tier-table">
                <thead><tr>
                  <th scope="col">{t("Hạng vé và giá", "Tier and price")}</th>
                  <th scope="col">{t("Trạng thái và nguồn", "Status and source")}</th>
                </tr></thead>
                <tbody>{offers.map((o) => (
                  <tr key={o.id}>
                  <th scope="row">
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
                  </th>
                  <td>
                    <TicketBadge status={o.status} />
                    <small>
                      {t("Kiểm tra", "Checked")}:{" "}
                      {dateTime(o.checkedAt, locale)}
                    </small>
                    {confirmed && o.explanation && <p>{o.explanation}</p>}
                    {concert ? (
                      <>
                        {confirmed && officialSellerUrl(o, e.evidence, now)?.startsWith("https://") ? (
                          <SourceLink
                            url={officialSellerUrl(o, e.evidence, now)}
                          >
                            {t(
                              "Đến trang bán vé chính thức",
                              "Go to official ticket seller",
                            )}
                          </SourceLink>
                        ) : (
                          <p className="muted">
                            {t(
                              "Chưa xác nhận link bán vé chính thức còn hiệu lực.",
                              "Current official seller link not confirmed.",
                            )}
                          </p>
                        )}
                        <button
                          type="button"
                          className="button secondary small"
                          disabled={!confirmed || verifying}
                          aria-pressed={selected === o.id}
                          aria-label={
                            (selected === o.id
                              ? t("Đã chọn loại vé: ", "Ticket type selected: ")
                              : t("Chọn loại vé: ", "Select ticket type: ")) +
                            o.category
                          }
                          onClick={() => {
                            setSelected(o.id);
                          }}
                        >
                          {selected === o.id
                            ? t("Đã chọn loại vé", "Ticket type selected")
                            : t("Chọn loại vé", "Select ticket type")}
                        </button>
                      </>
                    ) : (
                      confirmed && officialSellerUrl(o, e.evidence, now)?.startsWith("https://") ? (
                        <SourceLink url={officialSellerUrl(o, e.evidence, now)}>
                          {t("Link đăng ký", "Registration link")}
                        </SourceLink>
                      ) : (
                        <p className="muted">{t("Chưa xác minh liên kết đăng ký.", "Registration link unverified.")}</p>
                      )
                    )}
                    {o.evidenceIds.length > 0 && (
                      <Sources
                        evidence={e.evidence.filter((s) =>
                          o.evidenceIds.includes(s.id),
                        )}
                      />
                    )}
                  </td>
                  </tr>
                ))}</tbody>
              </table>
            )}
            {confirmed && e.registrationConditions && (
              <p>{e.registrationConditions}</p>
            )}
            <div className="verify-box">
              <h3>
                <ShieldCheck size={20} aria-hidden="true" />
                {t("Kiểm tra trạng thái vé", "Verify ticket status")}
              </h3>
              {e.offers.length > 0 && (
                <label className="field">
                  {t("Loại vé", "Ticket type")}
                  <select
                    disabled={!confirmed || verifying}
                    value={selected}
                    onChange={(ev) => {
                      setSelected(ev.target.value);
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
              {!verifyError && verification?.status !== "UNKNOWN" && (
                <button
                  className="button primary"
                  disabled={!confirmed || verifying}
                  onClick={() => void verify()}
                >
                  {verifying
                    ? t("Đang kiểm tra…", "Checking…")
                    : t("Xác minh lại", "Recheck status")}
                </button>
              )}
              {verifying && <Busy />}
              {!verifying && Boolean(verifyError) && (
                <ErrorNotice
                  context="verification"
                  error={verifyError}
                  onRetry={canRetry ? () => void verify() : undefined}
                />
              )}
              {!verifying &&
                (Boolean(verifyError) ||
                  verification?.status === "UNKNOWN") && (
                  <div className="verification-result" role="status">
                    <TicketBadge status="UNKNOWN" />
                    <p>
                      {t(
                        "Lịch sự kiện chưa xác nhận giá hoặc số vé còn lại. Hãy hỏi đơn vị tổ chức trước khi đặt vé.",
                        "The schedule does not confirm prices or availability. Ask the organizer before booking.",
                      )}
                    </p>
                    <SourceLink url={scheduleUrl}>
                      {t("Xem nguồn lịch sự kiện", "View schedule source")}
                    </SourceLink>
                  </div>
                )}
              {!verifying && verification && !unavailable && (
                <div className="verification-result" role="status">
                  <strong>
                    {selectedOffer?.category ??
                      t("Sự kiện chung", "General event")}
                  </strong>
                  {verification.status !== "UNKNOWN" && (
                    <TicketBadge
                      status={
                        concert
                          ? currentConcertStatus(
                              {
                                status: verification.status,
                                checkedAt: verification.checkedAt,
                                evidenceIds: verification.evidence.map(
                                  (e) => e.id,
                                ),
                              },
                              verification.evidence,
                              now,
                            )
                          : displayTicketStatus(
                              verification.status,
                              verification.checkedAt,
                              verification.evidence,
                            )
                      }
                    />
                  )}
                  {verification.checkedAt && (
                    <p>
                      {t("Kiểm tra", "Checked")}:{" "}
                      {dateTime(verification.checkedAt, locale)}
                    </p>
                  )}
                  {verification.explanation && (
                    <p>{verification.explanation}</p>
                  )}
                  <Warnings warnings={verification.warnings} />
                  {verification.evidence.length > 0 && (
                    <Sources evidence={verification.evidence} />
                  )}
                </div>
              )}
            </div>
            {concert && confirmed && selectedOffer && (
              <ConcertHistoryView
                key={e.id + ":" + selectedOffer.id}
                eventId={e.id}
                offerId={selectedOffer.id}
                category={selectedOffer.category}
              />
            )}
            {concert && confirmed && e.offers.length > 0 && !selectedOffer && (
              <p className="muted">
                {t(
                  "Chọn một loại vé để xem lịch sử giá. Việc chọn không giữ chỗ hoặc mua vé.",
                  "Select a ticket type to view its price history. Selecting does not reserve or buy tickets.",
                )}
              </p>
            )}
          </section>}
          <section className="panel">
            <h2>
              <Accessibility size={23} aria-hidden="true" />
              {t("Khả năng tiếp cận", "Accessibility")}
            </h2>
            {confirmed &&
            e.accessibility.status === "verified" &&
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
          {confirmed && <RelatedEvents event={e} now={observationClock(now)} />}
        </div>
        <aside className="aside-stack">
          {confirmed && <Venue event={e} now={observationClock(now)} />}
          <div className="panel">
            <Bookmark className="accent-icon" aria-hidden="true" />
            <h3>{t("Theo dõi cơ hội", "Watch this opportunity")}</h3>
            <p className="muted">
              {t(
                "Lưu sự kiện và yêu cầu theo dõi thay đổi. Thông báo chỉ trong ứng dụng; không cam kết email, SMS hoặc thời gian thực.",
                "Save the event and request change monitoring. Alerts are in-app only; no email, SMS or real-time delivery is promised.",
              )}
            </p>
            <label className="check-line">
              <input
                type="checkbox"
                disabled={!active || watching || saved}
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
              disabled={!active || !consent || watching || saved}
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
