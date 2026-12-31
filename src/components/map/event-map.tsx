"use client";

import Image from "next/image";
import { eventArtwork } from "@/lib/event-artwork";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  Maximize,
  Minimize,
  List,
  Map as MapIcon,
  Columns2,
  WifiOff,
  Bookmark,
  ChevronDown,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { API_PATHS, type CatalogSearchResponse } from "@/contracts/eventlink";
import { apiRequest, ApiRequestError, jsonBody } from "@/lib/api";
import { isWatchResponse } from "@/lib/validate";
import { useListReturn, useRememberList } from "@/lib/list-return";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { dateTime } from "@/lib/format";
import { categoryLabel } from "@/lib/event-labels";
import {
  catalogPage,
  mappedPage,
  mergeSchedules,
  defaults,
  directions,
  mapRows,
  type Position,
  type MapSnapshot,
  type MapRow,
} from "@/lib/event-map";
import { EventSkeleton, ErrorNotice, OfferPrice, SourceLink } from "../common";
import styles from "./map.module.css";

const Atlas = dynamic(() => import("./atlas"), { ssr: false });
const categories = [
  "concert",
  "culture",
  "community",
  "education",
  "career",
  "exhibition",
  "sports",
  "esports",
  "other",
];
const empty: MapSnapshot = {
  events: [],
  mapped: [],
  mapCursor: null,
  filters: defaults,
  cursor: null,
  persisted: [],
  scroll: 0,
  expanded: true,
};

function Watch({ id }: { id: string }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<
    "ready" | "confirm" | "saving" | "saved"
  >("ready");
  const [error, setError] = useState<unknown>();
  async function watch() {
    if (status === "ready") {
      setStatus("confirm");
      return;
    }
    if (status !== "confirm") return;
    setError(undefined);
    setStatus("saving");
    try {
      const data = await apiRequest(
        API_PATHS.watchlist,
        isWatchResponse,
        jsonBody({ eventId: id, consent: true }),
      );
      if (!data.watch.enabled || data.watch.eventId !== id)
        throw new ApiRequestError("INVALID_RESPONSE", 200);
      setStatus("saved");
    } catch (e) {
      setError(e);
      setStatus("confirm");
    }
  }
  if (status === "saved")
    return (
      <Link href="/watchlist" className="text-button">
        {t("Đang theo dõi", "Watching")}
      </Link>
    );
  return (
    <>
      <button
        type="button"
        className="button secondary small"
        disabled={status === "saving"}
        onClick={() => void watch()}
      >
        <Bookmark size={15} />
        {status === "confirm"
          ? t("Đồng ý theo dõi", "Confirm watch")
          : t("Theo dõi", "Watch")}
      </button>
      {status === "confirm" && (
        <button
          className="text-button"
          onClick={() => {
            setStatus("ready");
            setError(undefined);
          }}
        >
          {t("Hủy", "Cancel")}
        </button>
      )}
      {!!error && <ErrorNotice error={error} />}
    </>
  );
}

function Facts({ row }: { row: MapRow }) {
  const { locale, t } = useI18n();
  const { event, point, offer, distance } = row;
  return (
    <>
      <span className={styles.meta}>
        {categoryLabel(event.category, locale)} ·{" "}
        {dateTime(event.startsAt, locale)}
      </span>
      <strong>{event.title}</strong>
      <span className={styles.venue}>
        <MapPin size={14} />
        {[event.venue, event.city].filter(Boolean).join(", ") ||
          t("Chưa rõ địa điểm", "Venue unknown")}
      </span>
      <span>
        {offer ? (
          <OfferPrice offer={offer} />
        ) : (
          t("Chưa rõ giá", "Price unknown")
        )}
        {!point
          ? " · " + t("Chưa có tọa độ", "No coordinates")
          : distance !== null
            ? " · " + distance.toFixed(1) + " km"
            : null}
      </span>
    </>
  );
}

export function EventMap() {
  const { t, locale, lowData } = useI18n();
  const [mode, setMode] = useState<"split" | "list" | "map">("split");
  const [hovered, setHovered] = useState<string>();
  const [fullscreen, setFullscreen] = useState(false);
  const [offline, setOffline] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; moved: boolean }>({
    start: 0,
    moved: false,
  });
  useEffect(() => {
    const connection = () => setOffline(!navigator.onLine);
    connection();
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);
  useEffect(() => {
    if (!fullscreen || !viewport.current) return;
    const root = viewport.current;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const hidden: Element[] = [];
    for (
      let node: HTMLElement | null = root;
      node && node !== document.body;
      node = node.parentElement
    ) {
      for (const sibling of Array.from(node.parentElement?.children ?? [])) {
        if (sibling !== node && !sibling.hasAttribute("inert")) {
          sibling.setAttribute("inert", "");
          hidden.push(sibling);
        }
      }
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
      document.body.style.overflow = old;
      hidden.forEach((el) => el.removeAttribute("inert"));
    };
  }, [fullscreen]);
  const restored = useListReturn()?.map;
  const [state, setState] = useState<
    MapSnapshot & { mapUnavailable?: boolean }
  >(() => {
    if (restored || typeof window === "undefined") return restored ?? empty;
    const id = new URLSearchParams(window.location.search).get("eventId");
    return id && /^[\w.:@-]{1,160}$/.test(id)
      ? { ...empty, selected: id }
      : empty;
  });
  const { events, filters, persisted, cursor, selected, expanded } = state;
  useRememberList("map", state);
  const [loading, setLoading] = useState(!restored);
  const [error, setError] = useState<unknown>();
  const [origin, setOrigin] = useState<Position>();
  const [radius, setRadius] = useState(10);
  const [location, setLocation] = useState<"idle" | "pending" | "denied">(
    "idle",
  );
  const locationSeq = useRef(0);

  const [batch, setBatch] = useState<{
    catalog: string | null;
    map?: string | null;
  }>();
  const list = useRef<HTMLDivElement>(null);
  const clock = observationClock(useConcertClock());
  useLayoutEffect(() => {
    if (restored && list.current) list.current.scrollTop = restored.scroll;
  }, [restored]);
  useEffect(
    () => () => {
      locationSeq.current++;
    },
    [],
  );
  useEffect(() => {
    if (restored && !batch) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(mapped: boolean, after: string | null | undefined) {
      if (after === null) return;
      const visited = new Set<string>();
      for (let i = 0; i < 4; i++) {
        if (after) visited.add(after);
        const page: CatalogSearchResponse = mapped
          ? await mappedPage(signal, after ?? undefined)
          : await catalogPage(
              new URLSearchParams(after ? { cursor: after } : {}),
              signal,
            );
        if (signal.aborted) return;
        if (page.nextCursor && visited.has(page.nextCursor))
          throw new ApiRequestError("INVALID_RESPONSE", 200);
        setState((prev) => {
          const data = mapped ? prev.mapped : prev.events;
          const merged = [
            ...new Map(
              [...data, ...page.events].map((e) => [e.id, e]),
            ).values(),
          ];
          return {
            ...prev,
            ...(mapped
              ? { mapped: merged, mapCursor: page.nextCursor }
              : { events: merged, cursor: page.nextCursor }),
            persisted: [
              ...new Set([
                ...prev.persisted,
                ...(page.persistedEventIds ?? []).filter((id) =>
                  page.events.some((e) => e.id === id),
                ),
              ]),
            ],
          };
        });
        if (!page.nextCursor) return;
        after = page.nextCursor;
      }
    }
    async function run() {
      setLoading(true);
      if (batch?.catalog !== null) setError(undefined);
      const [general, points] = await Promise.allSettled([
        load(false, batch?.catalog),
        load(true, batch?.map),
      ]);
      if (signal.aborted) return;
      if (general.status === "rejected") setError(general.reason);
      // Keep the last successful page and its cursor for a map-only retry.
      if (batch?.map !== null)
        setState((prev) => ({
          ...prev,
          mapUnavailable: points.status === "rejected",
        }));
      setLoading(false);
    }
    void run();
    return () => controller.abort();
  }, [restored, batch]);
  const rows = useMemo(
    () =>
      mapRows(
        mergeSchedules(events, state.mapped),
        filters,
        clock,
        origin,
        radius,
      ),
    [events, state.mapped, filters, clock, origin, radius],
  );
  const pins = useMemo(
    () =>
      rows.flatMap(({ event, point }) =>
        point
          ? [
              {
                id: event.id,
                title: event.title,
                category: event.category,
                point,
              },
            ]
          : [],
      ),
    [rows],
  );
  const current = rows.find((r) => r.event.id === selected);
  const sameVenue = current?.point
    ? rows.filter(
        ({ point }) =>
          point &&
          point.latitude === current.point?.latitude &&
          point.longitude === current.point.longitude,
      )
    : [];
  const position = current ? sameVenue.indexOf(current) : -1;
  const select = useCallback((id?: string) => {
    setState((prev) => ({
      ...prev,
      selected: id,
      expanded: id ? false : prev.expanded,
    }));
    if (id)
      requestAnimationFrame(() => {
        const parent = list.current;
        const el = parent?.querySelector<HTMLElement>('[aria-pressed="true"]');
        if (parent && el)
          parent.scrollTop +=
            el.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      });
  }, []);
  const saveView = useCallback(
    (view: MapSnapshot["view"]) => setState((p) => ({ ...p, view })),
    [],
  );
  function stopLocation() {
    locationSeq.current++;
    setOrigin(undefined);
    setLocation("idle");
    setRadius(10);
  }
  function resetView() {
    stopLocation();
    setState((prev) => ({ ...prev, view: undefined, selected: undefined }));
  }
  function change(patch: Partial<typeof filters>) {
    if (location === "pending") stopLocation();
    setState((prev) => ({
      ...prev,
      filters: { ...prev.filters, ...patch },
      selected: undefined,
      expanded: true,
    }));
    list.current?.scrollTo(0, 0);
  }
  function locate() {
    if (origin || location === "pending") {
      resetView();
      return;
    }
    if (!pins.length || state.mapUnavailable || loading) return;
    const seq = ++locationSeq.current;
    setLocation("pending");
    function denied() {
      if (locationSeq.current === seq) setLocation("denied");
    }
    if (!navigator.geolocation) return denied();
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (seq !== locationSeq.current) return;
          const { latitude, longitude } = coords;
          if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180))
            return denied();
          setOrigin({ latitude, longitude });
          setLocation("idle");
          change({});
        },
        denied,
        { timeout: 10000, maximumAge: 0, enableHighAccuracy: false },
      );
    } catch {
      denied();
    }
  }
  const nextMap = state.mapUnavailable ? null : state.mapCursor;
  function more() {
    setBatch({ catalog: cursor ?? (error ? "" : null), map: nextMap });
  }
  const count =
    t("Sự kiện", "Events") +
    " (" +
    rows.length +
    ") · " +
    pins.length +
    " " +
    t("có tọa độ", "mapped");
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <h1>
          {t("Bản đồ ", "Event ")}
          <em>{t("sự kiện", "map")}</em>
        </h1>
        <div className={styles.actions}>
          {origin && (
            <select
              aria-label={t("Bán kính", "Radius")}
              value={radius}
              onChange={(e) => {
                setRadius(Number(e.target.value));
                change({});
              }}
            >
              {[2, 5, 10, 20, 50].map((k) => (
                <option key={k} value={k}>
                  {k} km
                </option>
              ))}
            </select>
          )}
          <button
            className="button primary"
            onClick={locate}
            disabled={
              (!pins.length || loading || state.mapUnavailable) &&
              !origin &&
              location !== "pending"
            }
            aria-pressed={!!origin}
          >
            <LocateFixed size={18} />
            {origin
              ? t("Tắt vị trí", "Stop using location")
              : location === "pending"
                ? t("Hủy định vị", "Cancel locating")
                : t("Gần tôi", "Near me")}
          </button>
        </div>
      </header>
      <div className={styles.filters} role="search">
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label={t("Thành phố, địa điểm, khu vực", "City, venue, area")}
            placeholder={t("Thành phố, địa điểm, khu vực", "City, venue, area")}
            value={filters.search}
            onChange={(e) => change({ search: e.target.value })}
          />
        </label>
        <select
          aria-label={t("Thể loại", "Category")}
          value={filters.category}
          onChange={(e) => change({ category: e.target.value })}
        >
          <option value="">{t("Tất cả thể loại", "All categories")}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {categoryLabel(c, locale)}
            </option>
          ))}
        </select>
        <input
          aria-label={t("Ngày diễn ra", "Event date")}
          type="date"
          value={filters.date}
          onChange={(e) => change({ date: e.target.value })}
        />
        <input
          type="number"
          min={0}
          max={1e9}
          inputMode="numeric"
          placeholder={t("Giá tối đa (VND)", "Max price (VND)")}
          aria-label={t("Giá tối đa (VND)", "Max price (VND)")}
          value={filters.budget}
          onChange={(e) => change({ budget: e.target.value })}
        />
        <button
          type="button"
          onClick={() => {
            change(defaults);
            if (origin) resetView();
          }}
        >
          {t("Xóa lọc", "Reset")}
        </button>
      </div>
      <p role="status" className={styles.info}>
        {!loading && state.mapUnavailable && (
          <>
            {t(
              "Không tải được dữ liệu bản đồ. Bạn vẫn có thể tìm theo thành phố hoặc địa điểm.",
              "Map data unavailable. You can still search by city or venue.",
            )}{" "}
            <button
              className="text-button"
              onClick={() =>
                setBatch({ catalog: null, map: state.mapCursor ?? undefined })
              }
            >
              {t("Thử tải lại bản đồ", "Retry map")}
            </button>
            <br />
          </>
        )}
        {!loading && !state.mapUnavailable && !origin && !pins.length && (
          <>
            {t(
              "Chưa có sự kiện nào có tọa độ trong kết quả này.",
              "No events in these results have coordinates.",
            )}
            <br />
          </>
        )}
        {location === "denied"
          ? t(
              "Không lấy được vị trí. Nhập thành phố hoặc địa điểm để tìm thủ công.",
              "Location unavailable. Enter a city or venue instead.",
            )
          : origin
            ? t(
                "Khoảng cách đường chim bay. Chỉ hiện nơi có tọa độ trong bán kính đã chọn.",
                "Straight-line distance. Only mapped venues in your radius are shown.",
              )
            : t(
                "Vị trí chỉ dùng trong lần xem này. Bật lớp đường phố sẽ tải vùng bản đồ từ OpenStreetMap.",
                "Location stays in this view. Street mode requests this area from OpenStreetMap.",
              )}
      </p>
      <div
        ref={viewport}
        className={styles.viewport}
        data-full={fullscreen}
        data-mode={mode}
      >
        <div className={styles.toolbar}>
          <div role="group" aria-label={t("Bố cục", "Layout")}>
            {(
              [
                ["split", Columns2, t("Kết hợp", "Split view")],
                ["list", List, t("Danh sách", "List view")],
                ["map", MapIcon, t("Bản đồ", "Map view")],
              ] as const
            ).map(([key, Icon, title]) => (
              <button
                key={key}
                type="button"
                title={title}
                aria-label={title}
                aria-pressed={mode === key}
                onClick={() => {
                  setMode(key);
                  setHovered(undefined);
                  if (key !== "map")
                    setState((p) => ({ ...p, expanded: true }));
                }}
              >
                <Icon size={16} />
                <span>{title}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={fullscreen}
            onClick={() => setFullscreen((f) => !f)}
            aria-label={
              fullscreen
                ? t("Thu nhỏ bản đồ", "Exit full screen")
                : t("Toàn màn hình", "Full screen")
            }
          >
            {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        </div>
        {offline && (
          <div className={styles.offline} role="status">
            <WifiOff size={17} />
            {t(
              "Đang ngoại tuyến. Các lịch đã tải vẫn xem được.",
              "Offline. Loaded schedules remain available.",
            )}
          </div>
        )}
        {!loading && selected && !current && !origin && !filters.search && (
          <p role="status">
            {t(
              "Không thấy sự kiện trong các lịch đã tải.",
              "Event not found in the loaded schedules.",
            )}
          </p>
        )}
        <div className={styles.layout} data-expanded={expanded}>
          <section
            className={styles.sheet}
            aria-label={t("Danh sách sự kiện", "Event list")}
          >
            <div className={styles.count}>{count}</div>
            <button
              className={styles.handle}
              aria-controls="map-list"
              aria-expanded={expanded}
              onPointerDown={(e) => {
                drag.current = { start: e.clientY, moved: false };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                const distance = e.clientY - drag.current.start;
                if (Math.abs(distance) < 28) return;
                drag.current.moved = true;
                setState((p) => ({ ...p, expanded: distance < 0 }));
              }}
              onClick={(e) => {
                if (!drag.current.moved || e.detail === 0)
                  setState((p) => ({ ...p, expanded: !p.expanded }));
              }}
            >
              {count}
              <ChevronDown size={17} />
            </button>
            <div
              id="map-list"
              ref={list}
              className={styles.list}
              onScroll={(e) => {
                const scroll = e.currentTarget.scrollTop;
                setState((p) => ({ ...p, scroll }));
              }}
            >
              {rows.map((row) => (
                <article
                  key={row.event.id}
                  className={styles.row}
                  data-selected={row.event.id === selected}
                  data-mapped={!!row.point}
                  onMouseEnter={() => setHovered(row.event.id)}
                  onMouseLeave={() => setHovered(undefined)}
                  onFocus={() => setHovered(row.event.id)}
                  onBlur={() => setHovered(undefined)}
                >
                  <button
                    className={styles.summary}
                    aria-pressed={selected === row.event.id}
                    onClick={() => {
                      if (mode === "list") setMode("split");
                      select(row.event.id);
                    }}
                  >
                    <Facts row={row} />
                  </button>
                  <div className={styles.actions}>
                    <Link
                      className="text-button"
                      prefetch={false}
                      href={"/events/" + encodeURIComponent(row.event.id)}
                    >
                      {t("Chi tiết", "Details")}
                      <ArrowUpRight size={14} />
                    </Link>
                    {persisted.includes(row.event.id) ? (
                      <Watch id={row.event.id} />
                    ) : (
                      <Link
                        prefetch={false}
                        href={"/events/" + encodeURIComponent(row.event.id)}
                        className="text-button"
                      >
                        {t("Kiểm tra theo dõi", "Check watch options")}
                      </Link>
                    )}
                  </div>
                </article>
              ))}
              {loading && (
                <EventSkeleton
                  variant={rows.length ? "more" : "list"}
                  label={t("Đang tải lịch…", "Loading schedules…")}
                />
              )}
              {!loading && !!error && (
                <ErrorNotice error={error} onRetry={more} />
              )}
              {!loading && !error && !rows.length && (
                <p>
                  {t(
                    "Chưa tìm thấy sự kiện phù hợp trong các lịch đã tải.",
                    "No matches in the loaded schedules.",
                  )}
                </p>
              )}
              {(cursor || nextMap) && !loading && !error && (
                <button className="button secondary" onClick={more}>
                  {t("Tải thêm lịch", "Load more schedules")}
                </button>
              )}
            </div>
          </section>
          <div className={styles.canvas}>
            {mode !== "list" && (
              <Atlas
                hovered={hovered}
                pins={pins}
                selected={current?.event.id}
                onSelect={select}
                // Discard the GPS viewport and tile opt-in when switching modes.
                key={origin ? "near" : "public"}
                initial={origin ? undefined : state.view}
                onReset={resetView}
                onView={origin ? undefined : saveView}
                origin={origin}
                radius={radius}
              />
            )}
            {current && (
              <aside className={styles.popup} aria-live="polite">
                <button
                  className={styles.close}
                  aria-label={t("Đóng thông tin", "Close information")}
                  onClick={() => select()}
                >
                  <X size={17} />
                </button>
                {sameVenue.length > 1 && (
                  <button
                    className={styles.cycle}
                    aria-label={t("Suất tiếp theo tại đây", "Next event here")}
                    onClick={() =>
                      select(
                        sameVenue[(position + 1) % sameVenue.length].event.id,
                      )
                    }
                  >
                    {t("Cùng địa điểm", "At this venue")} · {position + 1}/
                    {sameVenue.length} →
                  </button>
                )}
                {!lowData && (
                  <Image
                    alt={t("Ảnh minh họa theo chủ đề", "Themed illustration")}
                    width={320}
                    height={84}
                    unoptimized
                    className={styles.art}
                    src={eventArtwork(current.event)}
                  />
                )}
                <Facts row={current} />
                <div className={styles.actions}>
                  <Link
                    className="text-button"
                    prefetch={false}
                    href={"/events/" + encodeURIComponent(current.event.id)}
                  >
                    {t("Chi tiết", "Details")}
                    <ArrowUpRight size={14} />
                  </Link>
                  {current.point && (
                    <>
                      <a
                        href={directions(current.point)}
                        rel="noreferrer"
                        target="_blank"
                      >
                        <Navigation size={14} /> Google Maps
                      </a>
                      <SourceLink url={current.point.sourceUrl}>
                        {t("Nguồn", "Source")}
                      </SourceLink>
                    </>
                  )}
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
