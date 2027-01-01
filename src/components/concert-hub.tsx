"use client";
import styles from "./program.module.css";
import {periodLabel,periodStart,type Period} from "@/lib/program";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Clock3,
  MapPin,
  Music2,
  Search,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ListMusic,
} from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { apiRequest } from "@/lib/api";
import { useListReturn, useRememberList, type ConcertRequest as RequestState } from "@/lib/list-return";
import {
  concertPath,
  isConcertPage,
  concertAgenda,
  vietnamDay,
  type ConcertItem,
  type ConcertPage,
  type ConcertFilters,
  type AgendaEntry,
} from "@/lib/concerts";
import { eventLifecycle } from "@/lib/event-lifecycle";
import { calendarTime } from "@/lib/concert-calendar";
import { ConcertCalendarAction } from "./concert-calendar-action";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { dateTime } from "@/lib/format";
import { defaultDiscoveryFilters, discoveryOffers, filterDiscovery, hasLocalFilters, type DiscoveryFilters } from "@/lib/discovery";
import { DiscoveryControls, DiscoverySource } from "./discovery-controls";
import {
  EventSkeleton,
  DiscoverLink,
  Empty,
  ErrorNotice,
  OfferPrice,
  Sources,
  TicketBadge,
} from "./common";

const emptyFilters: ConcertFilters = {
  keyword: "",
  city: "",
  from: "",
  to: "",
};
type LoadState =
  | { kind: "loading" }
  | { kind: "error"; error: unknown }
  | { kind: "success"; data: ConcertPage };

function Countdown({ at, now }: { at: string | null; now: number }) {
  const { t } = useI18n();
  if (!at || !now) return null;
  const remaining = Date.parse(at) - now;
  if (remaining <= 0)
    return (
      <small>
        {t(
          "Đã qua mốc thời gian ghi nhận; không xác nhận còn vé.",
          "Recorded time has passed; availability is not confirmed.",
        )}
      </small>
    );
  const hours = Math.floor(remaining / 3600000),
    days = Math.floor(hours / 24),
    minutes = Math.floor((remaining % 3600000) / 60000);
  return (
    <small className="concert-countdown">
      {days > 0 ? days + " " + t("ngày", "d") + " · " : ""}
      {hours % 24} {t("giờ", "h")} · {minutes} {t("phút", "min")}
    </small>
  );
}
function ConcertCard({ item, now }: { item: ConcertItem; now: number }) {
  const { t, locale } = useI18n(),
    e = item.event;
  const date = e.startsAt
    ? dateTime(e.startsAt, locale)
    : t("Chưa rõ lịch diễn", "Performance date unknown");
  const evidenceNow = observationClock(now);
  const saleAt = calendarTime(item, "sale", evidenceNow);
  const started = e.startsAt && Date.parse(e.startsAt) <= evidenceNow;
  const ongoing = started && eventLifecycle(e, evidenceNow).phase === "HAPPENING_NOW";
  return (
    <article id={"show-"+encodeURIComponent(e.id)} tabIndex={-1} className="concert-card">
      <div className="concert-card-date">
        <CalendarDays size={19} aria-hidden="true" />
        <span>{date}</span>
      </div>
      <div className="concert-card-content">
        <h2>
          <Link href={"/events/" + encodeURIComponent(e.id)}>{e.title}</Link>
        </h2>
        {started && (
          <small className="muted">
            {ongoing
              ? t("Đang diễn ra theo lịch", "In progress as scheduled")
              : t("Đã qua giờ bắt đầu · chưa rõ giờ kết thúc", "Start time has passed · end time unknown")}
          </small>
        )}
        <p className="concert-artist">
          {item.artistNames?.length
            ? item.artistNames.join(" · ")
            : t("Chưa có nghệ sĩ được xác nhận", "Artist names not confirmed")}
        </p>
        <p className="concert-location">
          <MapPin size={16} aria-hidden="true" />
          {[e.venue, e.city].filter(Boolean).join(" · ") ||
            t("Địa điểm chưa rõ", "Venue unknown")}
        </p>
        {item.onSaleAt && <div className="concert-sale">
          <span>{t("Mốc mở bán", "Sale launch")}</span>
          <strong>{dateTime(saleAt, locale)}</strong>
          <Countdown at={saleAt} now={now} />
          <ConcertCalendarAction item={item} kind="sale" now={evidenceNow} />
        </div>}
        {e.offers.length ? (
          <div className="concert-offer-preview">
            {discoveryOffers(e, now, false, evidenceNow).map((current) => {
              const o = current;
              return (
                <div key={o.id} className="concert-offer-preview-row">
                  <span>
                    {o.category}
                    <small>{dateTime(o.checkedAt, locale)}</small>
                  </span>
                  <div>
                    <strong>
                      <OfferPrice offer={current} />
                    </strong>
                    <TicketBadge status={current.status} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted">
            {t(
              "Chưa xác nhận giá vé. Xem nguồn sự kiện để kiểm tra.",
              "Ticket prices are unconfirmed. Check the event source.",
            )}
          </p>
        )}
        <ConcertCalendarAction item={item} kind="performance" now={now} />
        <div className="concert-sync-meta">
          <span>
            {t("Đồng bộ sự kiện", "Event synced")}:{" "}
            {dateTime(item.lastSyncedAt, locale)}
          </span>
          <DiscoverySource event={e} now={now} />
        </div>
        <details className="trace">
          <summary>
            {t(
              "Xem nguồn và thời điểm quan sát",
              "View sources and observation times",
            )}
          </summary>
          <Sources evidence={e.evidence} />
        </details>
        <Link
          className="button primary concert-detail-link"
          href={"/events/" + encodeURIComponent(e.id)}
        >
          {e.offers.length
            ? t("Xem vé và nguồn sự kiện", "Tickets and event sources")
            : t("Xem chi tiết sự kiện", "View event details")}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function CalendarAgenda({ items, now }: { items: ConcertItem[]; now: number }) {
  const { t, locale } = useI18n();
  const evidenceNow = observationClock(now);
  const [period,setPeriod]=useState<Period>("day");
  const groups = new Map<string, AgendaEntry[]>();
  for (const entry of concertAgenda(
    items.map((item) => ({
      ...item,
      onSaleAt: calendarTime(item, "sale", evidenceNow),
    })),
  )) {
    const key = entry.at ? periodStart(vietnamDay(entry.at),period) : "unknown";
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  return (
    <div className="concert-agenda">
      <p className="muted">
        {t(
          "Lịch theo giờ Việt Nam · Các mốc trên trang kết quả hiện tại.",
          "Vietnam time · Dates from the current result page.",
        )}
      </p>
      <div role="group" className={styles.period} aria-label={t("Nhóm lịch theo","Group schedule by")}>
        {(["day","week","month"] as const).map(mode=><button key={mode} type="button" aria-pressed={period===mode} onClick={()=>setPeriod(mode)}>{mode==="day"?t("Ngày","Day"):mode==="week"?t("Tuần","Week"):t("Tháng","Month")}</button>)}
      </div>
      {[...groups].map(([day, entries]) => (
        <section key={day} className="concert-agenda-day">
          <h2>
            {periodLabel(day,period,locale)}
          </h2>
          <div className="concert-agenda-rows">
            {entries.map(({ item, kind, at }) => (
              <article
                key={item.event.id + ":" + kind}
                className="concert-agenda-row"
              >
                <div className="concert-agenda-time">
                  <span
                    className={
                      "status-badge " +
                      (kind === "sale" ? "concert-sale-badge" : "")
                    }
                  >
                    {kind === "sale"
                      ? t("Mở bán", "Sale launch")
                      : t("Biểu diễn", "Performance")}
                  </span>
                  <strong>
                    {at ? dateTime(at, locale) : t("Chưa rõ", "Unknown")}
                  </strong>
                  <Countdown at={at} now={now} />
                </div>
                <div className="concert-agenda-event">
                  <h3>
                    <Link href={"/events/" + encodeURIComponent(item.event.id)}>
                      {item.event.title}
                    </Link>
                  </h3>
                  <p>
                    {item.artistNames?.length
                      ? item.artistNames.join(" · ")
                      : t("Nghệ sĩ chưa xác nhận", "Artist not confirmed")}
                  </p>
                  <small>
                    {item.event.city ?? t("Thành phố chưa rõ", "City unknown")}{" "}
                    · {t("Đồng bộ", "Synced")}:{" "}
                    {dateTime(item.lastSyncedAt, locale)}
                  </small>
                  <DiscoverySource event={item.event} now={now} />
                </div>
                <div className="concert-agenda-actions">
                  <Link
                    className="button secondary small"
                    href={"/events/" + encodeURIComponent(item.event.id)}
                  >
                    {t("Chi tiết vé", "Ticket details")}
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                  <ConcertCalendarAction
                    item={item}
                    kind={kind}
                    now={evidenceNow}
                  />
                  {kind === "sale" &&
                    at &&
                    item.event.evidence.some(
                      (e) => e.claim === "ticket_sale_start",
                    ) && (
                      <details className="trace">
                        <summary>
                          {t("Nguồn mốc mở bán", "Sale launch sources")}
                        </summary>
                        <Sources
                          evidence={item.event.evidence.filter(
                            (e) => e.claim === "ticket_sale_start",
                          )}
                        />
                      </details>
                    )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function ConcertHub({ mode }: { mode: "hub" | "calendar" }) {
  const { t, locale, lowData } = useI18n(),
    now = useConcertClock();
  const initial = useListReturn()?.concerts;
  const [draft, setDraft] = useState<ConcertFilters>(initial?.draft ?? emptyFilters);
  const [request, setRequest] = useState<RequestState>(initial?.request ?? {
    filters: emptyFilters,
    cursors: [null],
    revision: 0,
  });
  const [state, setState] = useState<LoadState>(
    initial?.data ? { kind: "success", data: initial.data } : { kind: "loading" },
  );
  const [invalidDates, setInvalidDates] = useState(false);
  const [localFilters, setLocalFilters] = useState<DiscoveryFilters>(initial?.localFilters ?? defaultDiscoveryFilters);
  const data = state.kind === "success" ? state.data : null;
  useRememberList("concerts", { draft, request, localFilters, data });
  useEffect(() => {
    if (initial?.data && request === initial.request) return;
    const controller = new AbortController();
    apiRequest(
      concertPath(request.filters, request.cursors.at(-1) ?? null),
      isConcertPage,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setState({ kind: "success", data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ kind: "error", error });
      });
    return () => controller.abort();
  }, [request, initial]);
  function load(next: RequestState) {
    setState({ kind: "loading" });
    setRequest(next);
  }
  function apply(e: FormEvent) {
    e.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setInvalidDates(true);
      return;
    }
    setInvalidDates(false);
    load({ filters: draft, cursors: [null], revision: request.revision + 1 });
  }
  function clearFilters() {
    setDraft(emptyFilters);
    setLocalFilters(defaultDiscoveryFilters);
    setInvalidDates(false);
    load({ filters: emptyFilters, cursors: [null], revision: request.revision + 1 });
  }
  function refresh() {
    load({ ...request, revision: request.revision + 1 });
  }
  const cursorLoop =
    data?.nextCursor != null && request.cursors.includes(data.nextCursor);
  const hasQuery = Object.values(request.filters).some(value => value.trim());
  const unsynced = !hasQuery && request.cursors.length === 1 && data?.nextCursor === null &&
    data.lastSuccessfulSyncAt === null;
  const through = observationClock(now);
  const visible = data ? filterDiscovery(data.items, item => item.event, defaultDiscoveryFilters, now, false, through) : [];
  const filtered = filterDiscovery(visible, item => item.event, localFilters, now, false, through);
  // Keep undated or already-started schedules available, behind upcoming
  // performances. Never override an explicit sort or the calendar grouping.
  const future = (item: ConcertItem) => !!item.event.startsAt && Date.parse(item.event.startsAt) > through;
  if (mode === "hub" && through && localFilters.sort === "default")
    filtered.sort((a, b) => Number(future(b)) - Number(future(a)));
  const withoutBudget = !filtered.length && localFilters.budget !== ""
    ? filterDiscovery(visible, item => item.event, { ...localFilters, budget: "" }, now, false, through)
    : [];
  const missingPrice = withoutBudget.some(({event}) => {
    const offers = discoveryOffers(event, now, false, through);
    return !offers.length || offers.every(o => o.priceMin == null && o.priceMax == null);
  });
  const localActive = hasLocalFilters(localFilters);
  const featured = mode === "hub" && now ? filtered.filter(({event}) =>
    event.startsAt && Date.parse(event.startsAt)>now && event.evidence.some(proof=>
      proof.claim==="event_identity" && proof.url===event.officialUrl &&
      ["official_organizer","authorized_seller"].includes(proof.sourceType) &&
      Date.parse(proof.retrievedAt)<=observationClock(now)
    )).sort((a,b)=>Date.parse(a.event.startsAt!)-Date.parse(b.event.startsAt!))[0] : null;
  return (
    <>
      <section className={"concert-hero "+styles.hub}>
        {!lowData && <div aria-hidden="true" className={styles.backdrop}/>}
        <div className="concert-hero-copy">
          <p className="concert-kicker">
            <Music2 size={17} aria-hidden="true" /> EVENTLINK ·{" "}
            {t("Âm nhạc Việt Nam", "Vietnam live music")}
          </p>
          <h1>
            {mode === "hub"
              ? t("Concert Hub", "Concert Hub")
              : t("Lịch concert", "Concert calendar")}
          </h1>
          <p>
            {mode === "hub"
              ? t(
                  "Tìm nghệ sĩ, lịch diễn và thông tin vé từ danh mục đã đồng bộ. Không cần hỏi AI để bắt đầu.",
                  "Find artists, show dates and ticket information from the synchronized catalog. No AI chat needed.",
                )
              : t(
                  "Theo dõi lịch biểu diễn và mốc mở bán đã biết. Xem thời gian tại Việt Nam và nguồn trước khi đăng ký.",
                  "Browse known performance and sale dates. Check Vietnam times and sources before booking.",
                )}
          </p>
          <nav
            className="concert-view-nav"
            aria-label={t("Chế độ khám phá concert", "Concert discovery views")}
          >
            <Link
              aria-current={mode === "hub" ? "page" : undefined}
              href="/concerts"
            >
              <ListMusic size={18} aria-hidden="true" />
              {t("Khám phá", "Discover")}
            </Link>
            <Link
              aria-current={mode === "calendar" ? "page" : undefined}
              href="/concerts/calendar"
            >
              <CalendarDays size={18} aria-hidden="true" />
              {t("Lịch concert", "Calendar")}
            </Link>
          </nav>
        </div>
        <div className="concert-hero-status">
          {featured ? <>
            <span>{t("Sắp diễn ra trên trang này","Next on this page")}</span>
            <a href={"#show-"+encodeURIComponent(encodeURIComponent(featured.event.id))}>{featured.event.title} ↘</a>
            <span>{[dateTime(featured.event.startsAt,locale),featured.event.city].filter(Boolean).join(" · ")}</span>
            <Countdown at={featured.event.startsAt} now={now}/>
          </> : <Clock3 size={23} aria-hidden="true" />}
          <span>
            {t(
              "Lần đồng bộ thành công gần nhất",
              "Last successful catalog sync",
            )}
          </span>
          <strong>
            {data
              ? dateTime(data.lastSuccessfulSyncAt, locale)
              : t("Chưa rõ", "Unknown")}
          </strong>
          <small>
            {t(
              "Đồng bộ không phải kiểm tra tồn vé trực tiếp.",
              "Sync is not a live inventory check.",
            )}
          </small>
        </div>
      </section>
      <form className="panel concert-filters" onSubmit={apply}>
        <label className="field concert-keyword">
          {t("Nghệ sĩ hoặc tên concert", "Artist or concert title")}
          <input
            value={draft.keyword}
            maxLength={120}
            placeholder={t(
              "Nhập tên nghệ sĩ hoặc concert",
              "Search artist or title",
            )}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
          />
        </label>
        <label className="field">
          {t("Thành phố", "City")}
          <input
            value={draft.city}
            maxLength={100}
            placeholder={t("Tất cả thành phố", "All cities")}
            onChange={(e) => setDraft({ ...draft, city: e.target.value })}
          />
        </label>
        <label className="field">
          {t("Từ ngày", "From date")}
          <input
            type="date"
            value={draft.from}
            onChange={(e) => { setInvalidDates(false); setDraft({ ...draft, from: e.target.value }); }}
          />
        </label>
        <label className="field">
          {t("Đến ngày", "To date")}
          <input
            type="date"
            value={draft.to}
            onChange={(e) => { setInvalidDates(false); setDraft({ ...draft, to: e.target.value }); }}
          />
        </label>
        <button className="button primary" type="submit">
          <Search size={18} aria-hidden="true" />
          {t("Lọc concert", "Filter concerts")}
        </button>
        <button
          className="text-button concert-clear"
          type="button"
          onClick={clearFilters}
        >
          {t("Xóa bộ lọc", "Clear filters")}
        </button>
        {invalidDates && (
          <p className="form-error" role="alert">
            {t("Ngày kết thúc phải từ ngày bắt đầu trở đi.", "End date must be on or after the start date.")}
          </p>
        )}
      </form>
      <section
        className="concert-results"
        aria-label={t("Kết quả concert", "Concert results")}
        aria-busy={state.kind === "loading"}
      >
        <div className="section-heading">
          <div>
            <h2>
              {mode === "hub"
                ? through && filtered.length && filtered.every(future)
                  ? t("Concert sắp tới", "Upcoming concerts")
                  : t("Danh sách concert", "Concert listings")
                : t("Lịch biểu diễn và mở bán", "Performances and ticket releases")}
            </h2>
            <p role="status">
              {data
                ? visible.length +
                  " " +
                  t("sự kiện trên trang ", "events on page ") +
                  request.cursors.length +
                  (localActive ? " · " + filtered.length + " " + t("phù hợp bộ lọc", "match refinements") : "")
                : t("Đọc từ danh mục máy chủ", "Read from server catalog")}
            </p>
          </div>
          <button
            type="button"
            className="button secondary small"
            disabled={state.kind === "loading"}
            onClick={refresh}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {t("Làm mới", "Refresh")}
          </button>
        </div>
        {data && <DiscoveryControls value={localFilters} onChange={setLocalFilters} scope="page" chronological={mode === "calendar"} />}
        {state.kind === "loading" ? (
          <div className="panel">
            <EventSkeleton
              label={t(
                "Đang tải danh mục concert…",
                "Loading concert catalog…",
              )}
            />
          </div>
        ) : state.kind === "error" ? (
          <div className="panel">
            <ErrorNotice error={state.error} onRetry={refresh} />
            <p className="muted">
              {t(
                "Bạn vẫn có thể tự tìm và xác minh sự kiện trong trang Khám phá.",
                "You can still manually search for and verify events in Discover.",
              )}
            </p>
            <DiscoverLink />
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="panel">
            <Empty
              title={unsynced
                ? t("Chưa ghi nhận nguồn đồng bộ thành công", "No successful source sync recorded")
                : data.nextCursor && !cursorLoop
                  ? t("Chưa có kết quả trên trang này", "No results on this page")
                  : t("Không có concert phù hợp", "No matching concerts")}
              description={unsynced
                ? t("Chưa có dữ liệu trong danh mục. Bạn có thể tìm sự kiện ở trang Khám phá.",
                    "No catalog data yet. You can search for events in Discover.")
                : data.nextCursor && !cursorLoop
                  ? t("Xem trang tiếp theo để tìm thêm concert.", "Check the next page for more concerts.")
                  : t("Thử thay đổi nghệ sĩ, thành phố hoặc khoảng ngày.", "Try another artist, city or date range.")}
              action={hasQuery ? (
                <button type="button" className="button secondary" onClick={clearFilters}>
                  {t("Xóa bộ lọc", "Clear filters")}
                </button>
              ) : <DiscoverLink />}
            />
          </div>
        ) : data && visible.length === 0 ? (
          <div className="panel"><Empty
            title={t("Các lịch trên trang này đã hết hạn", "Schedules on this page have expired")}
            description={t("Làm mới để cập nhật danh sách concert.", "Refresh to update the concert list.")}
            action={<button type="button" className="button secondary" onClick={refresh}>{t("Cập nhật danh sách", "Update listings")}</button>}
          /></div>
        ) : missingPrice ? (
          <div className="panel"><Empty
            title={t("Chưa tìm thấy vé khớp ngân sách trên trang này", "No matching ticket prices on this page")}
            description={t("Một số lịch chưa có giá xác nhận nên được loại khỏi kết quả lọc. Bạn có thể xem lịch và kiểm tra nguồn.", "Some shows lack confirmed prices and are excluded. View the schedules and check their sources.")}
            action={<button type="button" className="button secondary" onClick={() => setLocalFilters({ ...localFilters, budget: "" })}>{t("Bỏ lọc ngân sách", "Clear ticket budget")}</button>}
          /></div>
        ) : data && filtered.length === 0 ? (
          <div className="panel"><Empty title={t("Không có concert phù hợp trên trang này", "No matching concerts on this page")}
            description={t("Đổi bộ lọc hoặc xem trang tiếp theo. Bộ lọc bổ sung chỉ áp dụng cho trang hiện tại.", "Change refinements or go to the next page. Additional filters apply only to the current page.")}
            action={<button type="button" className="button secondary" onClick={() => setLocalFilters(defaultDiscoveryFilters)}>{t("Đặt lại lọc", "Reset refinements")}</button>} /></div>
        ) : (
          data &&
          (mode === "hub" ? (
            <div className="concert-grid">
              {filtered.map((item) => (
                <ConcertCard key={item.event.id} item={item} now={now} />
              ))}
            </div>
          ) : (
            <CalendarAgenda items={filtered} now={now} />
          ))
        )}
        {data && (
          <div className="concert-pagination">
            <button
              type="button"
              className="button secondary"
              disabled={request.cursors.length === 1}
              onClick={() =>
                load({ ...request, cursors: request.cursors.slice(0, -1) })
              }
            >
              <ChevronLeft size={18} aria-hidden="true" />
              {t("Trang trước", "Previous")}
            </button>
            <span>
              {t("Trang", "Page")} {request.cursors.length}
            </span>
            <button
              type="button"
              className="button secondary"
              disabled={data.nextCursor === null || cursorLoop}
              onClick={() => {
                if (data.nextCursor !== null && !cursorLoop)
                  load({
                    ...request,
                    cursors: [...request.cursors, data.nextCursor],
                  });
              }}
            >
              {t("Trang tiếp", "Next")}
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {cursorLoop && (
          <p className="notice caution" role="status">
            {t(
              "Máy chủ trả về con trỏ đã sử dụng. Hãy làm mới danh mục.",
              "The server returned a repeated cursor. Refresh the catalog.",
            )}
          </p>
        )}
      </section>
    </>
  );
}
