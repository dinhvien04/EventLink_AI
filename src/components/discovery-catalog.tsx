"use client";
import { useRememberList, type CatalogPage as Page, type Lists } from "@/lib/list-return";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  CalendarDays,
  MapPin,
  ArrowRight,
  RefreshCw,
  Plus,
} from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { apiRequest, ApiRequestError } from "@/lib/api";
import { concertPath, isConcertPage, type ConcertPage } from "@/lib/concerts";
import type { CatalogSearchResponse } from "@/contracts/eventlink";
import { isSearch } from "@/lib/validate";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { dateTime } from "@/lib/format";
import { discoveryOffers } from "@/lib/discovery";
import { isDiscoveryVisible } from "@/lib/event-lifecycle";
import { categoryLabel } from "@/lib/event-labels";
import { eventArtwork } from "@/lib/event-artwork";
import { EventSkeleton, Empty, ErrorNotice, TicketBadge, OfferPrice } from "./common";
import { DiscoverySource } from "./discovery-controls";
import { Spotlight } from "./spotlight";
import { EventReel } from "./event-reel";

const categories = [
  "concert",
  "culture",
  "sports",
  "exhibition",
  "community",
  "education",
  "career",
  "esports",
  "other",
];
const pageSize = 12;

async function loadPage(
  signal: AbortSignal,
  category: string,
  previous: Page | null,
): Promise<Page> {
  const cursor = previous?.nextCursor ?? null;
  if (previous?.all !== false) {
    const params = new URLSearchParams({ limit: String(pageSize) });
    if (category) params.set("categories", category);
    if (cursor) params.set("cursor", cursor);
    try {
      const page = await apiRequest(
        "/api/catalog/events?" + params,
        (data): data is CatalogSearchResponse =>
          isSearch(data) &&
          data.events.length <= pageSize &&
          "nextCursor" in data &&
          (data.nextCursor === null || typeof data.nextCursor === "string"),
        { signal },
      );
      return {
        all: true,
        items: page.events.map((event) => ({ event, lastSyncedAt: null })),
        nextCursor: page.nextCursor,
        lastSuccessfulSyncAt: page.freshness.checkedAt,
      };
    } catch (error) {
      // Never mix a concert-only page into filtered or paginated catalog results.
      if (
        previous ||
        category ||
        signal.aborted ||
        !(error instanceof ApiRequestError) ||
        ![404, 503].includes(error.status)
      )
        throw error;
    }
  }
  const page = await apiRequest(
    concertPath({ keyword: "", city: "", from: "", to: "" }, cursor, 6),
    (value): value is ConcertPage =>
      isConcertPage(value) && value.items.length <= 6,
    { signal },
  );
  return { ...page, all: false };
}

export function DiscoveryCatalog({ initial }: {
  initial?: Lists["catalog"];
}) {
  const { t, locale, lowData } = useI18n();
  const now = useConcertClock();
  const [query, setQuery] = useState<{
    category: string;
    previous: Page | null;
    restored?: boolean;
  }>({ category: initial?.category ?? "", previous: null, restored: !!initial?.page });
  const [page, setPage] = useState<Page | null>(initial?.page ?? null);
  const [error, setError] = useState<unknown>(null);
  const [first, setFirst] = useState<ConcertPage["items"]>(initial?.first ?? []);
  const { category, previous } = query;
  const loading = !page && !error;
  const data = page ?? previous;
  useRememberList("catalog", { category, page: data, first });
  const all = data?.all ?? true;
  function request(category: string, previous: Page | null = null) {
    setPage(null);
    setError(null);
    setQuery({ category, previous });
  }
  useEffect(() => {
    if (query.restored) return;
    const controller = new AbortController();
    loadPage(controller.signal, query.category, query.previous)
      .then((next) => {
        if (controller.signal.aborted) return;
        const prior = query.previous;
        const unique = new Map(
          (prior?.items ?? []).map((item) => [item.event.id, item]),
        );
        for (const item of next.items) unique.set(item.event.id, item);
        setPage({
          ...next,
          items: [...unique.values()],
          nextCursor:
            next.nextCursor === prior?.nextCursor ? null : next.nextCursor,
        });
        if (!query.category && !prior) setFirst([...unique.values()]);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e);
      });
    return () => controller.abort();
  }, [query]);
  const visible = ({ event }: ConcertPage["items"][number]) =>
    isDiscoveryVisible(event, observationClock(now));
  const items = data?.items.filter(visible) ?? [];
  const featured = first.filter(visible).map(({ event }) => event);
  const pick =
    featured.find((e) => e.category === "concert") ??
    featured.find((e) => e.category === "culture");
  return (
    <>
      {!lowData && featured.length > 1 && <EventReel events={featured} />}
      {!!pick && <Spotlight event={pick} />}
      <section
        id="catalog"
        className="calendar discovery-catalog"
        aria-label={
          all
            ? t("Danh mục sự kiện đã lưu", "Saved event catalog")
            : t("Danh mục concert đã lưu", "Saved concert catalog")
        }
        aria-busy={loading}
      >
        <div className="section-heading">
          <div>
            <h2>
              {all
                ? t("Sự kiện trong danh mục", "Events in the catalog")
                : t("Concert trong danh mục", "Concerts in the catalog")}
            </h2>
            {data && (
              <p>
                {all
                  ? t("Bằng chứng gần nhất", "Latest evidence")
                  : t("Đồng bộ thành công gần nhất", "Last successful sync")}
                : {dateTime(data.lastSuccessfulSyncAt, locale)}
              </p>
            )}
          </div>
          <button
            className="button secondary small"
            type="button"
            disabled={loading}
            onClick={() => request(category)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {t("Làm mới", "Refresh")}
          </button>
        </div>
        {all && (
          <div
            className="catalog-tabs"
            role="group"
            aria-label={t("Lọc theo chủ đề", "Filter by topic")}
          >
            {["", ...categories].map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={category === id}
                onClick={() => request(id)}
              >
                {id ? categoryLabel(id, locale) : t("Tất cả", "All")}
              </button>
            ))}
          </div>
        )}
        {!!items.length && (
          <>
            {!lowData && (
              <small className="muted">
                {t(
                  "Ảnh minh họa theo chủ đề · Giờ Việt Nam",
                  "Themed illustrations · Vietnam time",
                )}
              </small>
            )}
            <div
              className={
                lowData
                  ? "discovery-catalog-list"
                  : "discovery-catalog-list illustrated"
              }
            >
              {items.map(({ event, artistNames, lastSyncedAt }) => {
                const offer = discoveryOffers(
                  event,
                  now,
                  false,
                  observationClock(now),
                )[0];
                return (
                  <article className="discovery-catalog-row" key={event.id}>
                    <div className="discovery-catalog-date">
                      <CalendarDays size={20} aria-hidden="true" />
                      <span>{dateTime(event.startsAt, locale)}</span>
                    </div>
                    {!lowData && (
                      <Image
                        alt=""
                        unoptimized
                        className="calendar-thumb"
                        src={eventArtwork(event)}
                        width={152}
                        height={108}
                      />
                    )}
                    <div className="discovery-catalog-main">
                      <h3>
                        <Link
                          href={
                            "/events/" +
                            encodeURIComponent(event.id) +
                            "?from=discover"
                          }
                        >
                          {event.title}
                        </Link>
                      </h3>
                      {!!artistNames?.length && (
                        <p className="muted">{artistNames.join(" · ")}</p>
                      )}
                      <p className="discovery-location">
                        <MapPin size={15} aria-hidden="true" />
                        {[event.venue, event.city].filter(Boolean).join(", ") ||
                          t("Chưa rõ địa điểm", "Venue unknown")}
                      </p>
                      <DiscoverySource event={event} now={now} />
                      {!all && (
                        <small className="muted">
                          {t("Đồng bộ sự kiện", "Event synced")}:{" "}
                          {dateTime(lastSyncedAt, locale)}
                        </small>
                      )}
                    </div>
                    <div className="discovery-catalog-ticket">
                      {offer && (
                        <small className="muted">{offer.category}</small>
                      )}
                      <strong>
                        {offer ? (
                          <OfferPrice offer={offer} />
                        ) : (
                          t("Chưa rõ giá", "Price unknown")
                        )}
                      </strong>
                      <TicketBadge status={offer?.status ?? "UNKNOWN"} />
                      <Link
                        className="button secondary small"
                        href={
                          "/events/" +
                          encodeURIComponent(event.id) +
                          "?from=discover"
                        }
                      >
                        {all
                          ? t("Chi tiết sự kiện", "Event details")
                          : t("Chi tiết concert", "Concert details")}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
        {loading ? (
          <EventSkeleton variant={previous ? "more" : "list"} label={t("Đang tải danh mục…", "Loading catalog…")} />
        ) : error ? (
          <ErrorNotice
            error={error}
            onRetry={() => request(category, previous)}
          />
        ) : (
          !items.length &&
          !data?.nextCursor && (
            <Empty
              title={
                all
                  ? t(
                      "Chưa có sự kiện trong danh mục",
                      "No events in the catalog",
                    )
                  : t(
                      "Chưa có concert trong danh mục",
                      "No concerts in the catalog",
                    )
              }
              action={category ? (
                <button type="button" className="button secondary" onClick={() => request("")}>
                  {t("Xem tất cả chủ đề", "Show all topics")}
                </button>
              ) : (
                <button type="button" className="button secondary"
                  onClick={() => document.querySelector<HTMLInputElement>(".main-search input")?.focus()}>
                  {t("Tìm bằng từ khóa", "Search by keyword")}
                </button>
              )}
              description={t(
                "Thử đổi chủ đề hoặc tìm sự kiện bằng từ khóa.",
                "Try a different topic or search by keyword.",
              )}
            />
          )
        )}
        <div className="catalog-end">
          <span role="status" className="muted">
            {items.length} {t("lịch hiển thị", "listings shown")}
          </span>
          {data?.nextCursor && !error && (
            <button
              type="button"
              disabled={loading}
              className="button secondary"
              onClick={() => request(category, data)}
            >
              <Plus size={17} aria-hidden="true" />
              {t("Xem thêm lịch", "Load more dates")}
            </button>
          )}
          <Link className="text-button" href="/concerts">
            {t("Mở Concert Hub", "Open Concert Hub")}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </>
  );
}
