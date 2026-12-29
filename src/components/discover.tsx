"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Search,
  MapPin,
  GraduationCap,
  BriefcaseBusiness,
  UsersRound,
  Palette,
  Accessibility,
  Sparkles,
  Wallet,
  ShieldCheck,
  SlidersHorizontal,
  Compass,
  Clock3,
} from "lucide-react";
import {
  API_PATHS,
  type EventCategory,
  type SearchEventsRequest,
  type SearchEventsResponse,
} from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { apiRequest, jsonBody } from "@/lib/api";
import { isSearch } from "@/lib/validate";
import { cacheEvents } from "@/lib/event-cache";
import { dateTime, parseAmount, safeUrl } from "@/lib/format";
import { defaultDiscoveryFilters, filterDiscovery, selectedDiscoveryOffer, type DiscoveryFilters } from "@/lib/discovery";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { DiscoveryControls, DiscoveryPager } from "./discovery-controls";
import { DiscoveryCatalog } from "./discovery-catalog";
import {
  Busy,
  Empty,
  ErrorNotice,
  EventCard,
  Sources,
  Warnings,
} from "./common";
export function Discover() {
  const { locale, t } = useI18n();
  const [keyword, setKeyword] = useState("");
  const [city, setCity] = useState("Hà Nội");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [budget, setBudget] = useState("");
  const [free, setFree] = useState(false);
  const [access, setAccess] = useState(false);
  const [category, setCategory] = useState<EventCategory | undefined>();
  const [advanced, setAdvanced] = useState(false);
  const [result, setResult] = useState<SearchEventsResponse | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [validation, setValidation] = useState<"dates" | "budget" | null>(null);
  const [localFilters, setLocalFilters] = useState<DiscoveryFilters>(defaultDiscoveryFilters);
  const [searchPage, setSearchPage] = useState(1);
  const now = useConcertClock();
  const through = observationClock(now);
  const filtered = result ? filterDiscovery(result.events, e => e, localFilters, now, result.freshness.stale, through) : [];
  const maxPages = Math.max(1, Math.ceil(filtered.length / 6));
  const visiblePage = Math.min(searchPage, maxPages);
  const showing = filtered.slice((visiblePage - 1) * 6, visiblePage * 6);
  const isSearching = pending || !!error || result !== null;
  const categories = [
    {
      id: "education" as const,
      icon: GraduationCap,
      label: t("Học tập", "Learning"),
    },
    {
      id: "career" as const,
      icon: BriefcaseBusiness,
      label: t("Việc làm", "Careers"),
    },
    {
      id: "community" as const,
      icon: UsersRound,
      label: t("Cộng đồng", "Community"),
    },
    { id: "culture" as const, icon: Palette, label: t("Văn hóa", "Culture") },
    { id: "concert" as const, icon: Compass, label: t("Âm nhạc", "Music") },
    { id: "sports" as const, icon: Compass, label: t("Thể thao", "Sports") },
    {
      id: "exhibition" as const,
      icon: Palette,
      label: t("Triển lãm", "Exhibitions"),
    },
    { id: "esports" as const, icon: Compass, label: t("Esports", "Esports") },
  ];
  async function search(override?: {
    keyword?: string;
    category?: EventCategory;
    freeOnly?: boolean;
  }) {
    if (pending) return;
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setValidation("dates");
      return;
    }
    const amount = parseAmount(budget);
    if (budget.trim() && amount === null) {
      setValidation("budget");
      return;
    }
    setValidation(null);
    const chosen = override?.category ?? category;
    const query: SearchEventsRequest = {
      locale,
      keyword: (override?.keyword ?? keyword).trim() || undefined,
      city: city.trim() || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      categories: chosen ? [chosen] : undefined,
      maxBudget: amount ?? undefined,
      freeOnly: override?.freeOnly ?? free,
      accessibilityPreferences: access ? ["wheelchair"] : undefined,
    };
    setLocalFilters(defaultDiscoveryFilters);
    setSearchPage(1);
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const data = await apiRequest(
        API_PATHS.search,
        isSearch,
        jsonBody(query),
      );
      cacheEvents(data.events);
      setResult(data);
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void search();
  };
  function quickSearch(cat: EventCategory, words: string) {
    setKeyword(words);
    setCategory(cat);
    setFree(true);
    void search({ keyword: words, category: cat, freeOnly: true });
  }
  return (
    <>
      <section className="discover-hero">
        <div className="hero-copy">
          <div className="hero-pill">
            <ShieldCheck size={16} aria-hidden="true" />
            {t("Khám phá dựa trên nguồn xác minh", "Source-backed discovery")}
          </div>
          <h1>
            {t("Cơ hội tốt.", "Good opportunities.")}
            <br />
            <span>{t("Trong tầm tay bạn.", "Within your reach.")}</span>
          </h1>
          <p>
            {t(
              "Tìm workshop, hội chợ việc làm và hoạt động cộng đồng phù hợp với ngân sách. Kiểm tra thông tin trước khi lên đường.",
              "Find workshops, career fairs and community events within your budget. Check the facts before you travel.",
            )}
          </p>
          <div className="hero-benefits">
            <span>
              <Wallet size={17} aria-hidden="true" />
              {t("Ưu tiên chi phí thấp", "Affordable first")}
            </span>
            <span>
              <Accessibility size={17} aria-hidden="true" />
              {t("Thông tin tiếp cận", "Accessibility evidence")}
            </span>
          </div>
        </div>
        <div className="hero-graphic" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="hero-pin pin-one">
            <GraduationCap size={26} />
          </div>
          <div className="hero-pin pin-two">
            <BriefcaseBusiness size={23} />
          </div>
          <div className="hero-pin pin-three">
            <UsersRound size={24} />
          </div>
          <div className="hero-center">
            <MapPin size={38} />
          </div>
        </div>
        <form className="search-panel" onSubmit={submit}>
          <div className="search-top">
            <label className="search-field main-search">
              <Search size={20} aria-hidden="true" />
              <span className="field-inner">
                <span>
                  {t("Bạn muốn tìm gì?", "What are you looking for?")}
                </span>
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={t(
                    "Workshop, hội chợ, triển lãm…",
                    "Workshops, career fairs, exhibitions…",
                  )}
                  maxLength={160}
                />
              </span>
            </label>
            <label className="search-field city-search">
              <MapPin size={20} aria-hidden="true" />
              <span className="field-inner">
                <span>{t("Thành phố", "City")}</span>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t("Nhập thành phố", "Enter a city")}
                  maxLength={100}
                />
              </span>
            </label>
            <button
              className="button primary search-button"
              disabled={pending}
              type="submit"
            >
              <Search size={18} aria-hidden="true" />
              {pending
                ? t("Đang tìm…", "Searching…")
                : t("Tìm sự kiện", "Find events")}
            </button>
          </div>
          <div className="search-controls">
            <label className="check-chip">
              <input
                type="checkbox"
                checked={free}
                onChange={(e) => setFree(e.target.checked)}
              />
              {t("Miễn phí", "Free admission")}
            </label>
            <label className="check-chip">
              <input
                type="checkbox"
                checked={access}
                onChange={(e) => setAccess(e.target.checked)}
              />
              {t("Có thông tin xe lăn", "Wheelchair access info")}
            </label>
            <button
              type="button"
              className="text-button filter-toggle"
              aria-expanded={advanced}
              onClick={() => setAdvanced(!advanced)}
            >
              <SlidersHorizontal size={17} aria-hidden="true" />
              {t("Bộ lọc nâng cao", "More filters")}
            </button>
          </div>
          {advanced && (
            <div className="advanced-grid">
              <label className="field">
                {t("Từ ngày", "From date")}
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => { setValidation(null); setDateFrom(e.target.value); }}
                />
              </label>
              <label className="field">
                {t("Đến ngày", "To date")}
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => { setValidation(null); setDateTo(e.target.value); }}
                />
              </label>
              <label className="field">
                {t("Giá vé tối đa (VND)", "Max ticket price (VND)")}
                <input
                  type="number"
                  min="0"
                  max="1000000000"
                  value={budget}
                  onChange={(e) => { setValidation(null); setBudget(e.target.value); }}
                  placeholder="100000"
                />
              </label>
              <label className="field">
                {t("Danh mục", "Category")}
                <select
                  value={category ?? ""}
                  onChange={(e) =>
                    setCategory(
                      (e.target.value || undefined) as
                        | EventCategory
                        | undefined,
                    )
                  }
                >
                  <option value="">{t("Tất cả", "All categories")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {validation && (
            <p className="form-error" role="alert">
              {validation === "dates"
              ? t("Ngày kết thúc phải từ ngày bắt đầu trở đi.", "End date must be on or after the start date.")
              : t("Giá vé tối đa không hợp lệ.", "Enter a valid maximum ticket price.")}
            </p>
          )}
        </form>
      </section>
      <section className="quick-section">
        <div className="section-heading">
          <div>
            <h2>{t("Khám phá cơ hội", "Explore opportunities")}</h2>
            <p>
              {t(
                "Chọn lĩnh vực phù hợp với bạn.",
                "Choose an area that interests you.",
              )}
            </p>
          </div>
          <Link className="text-button" href="/assistant">
            <Sparkles size={17} aria-hidden="true" />
            {t("Hỏi trợ lý AI", "Ask AI Assistant")}{" "}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <div className="category-grid">
          {categories.slice(0, 4).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              className={"category-tile " + (category === id ? "selected" : "")}
              aria-pressed={category === id}
              disabled={pending}
              onClick={() =>
                quickSearch(
                  id,
                  id === "education"
                    ? t("workshop học tập", "learning workshop")
                    : id === "career"
                      ? t("hội chợ việc làm", "career fair")
                      : id === "community"
                        ? t("hoạt động cộng đồng", "community activities")
                        : t("sự kiện văn hóa", "cultural events"),
                )
              }
            >
              <span className={"category-icon " + id}>
                <Icon size={23} aria-hidden="true" />
              </span>
              <span>
                <strong>{label}</strong>
                <small>{t("Tìm sự kiện miễn phí", "Find free events")}</small>
              </span>
              <ArrowRight
                size={17}
                aria-hidden="true"
                className="category-arrow"
              />
            </button>
          ))}
        </div>
      </section>
      <div className="discover-content">
        <section
          className="panel results-panel"
          aria-label={t("Kết quả sự kiện", "Event results")}
        >
          {isSearching && <div className="section-heading">
            <div>
              <h2>{t("Kết quả tìm kiếm", "Search results")}</h2>
              <p>
                {result
                  ? result.events.length +
                    " " +
                    t("sự kiện từ dịch vụ", "events returned by the service")
                  : t(
                      "Kết quả thực tế sẽ hiển thị tại đây.",
                      "Live search results will appear here.",
                    )}
              </p>
            </div>
            {result && (
              <span className="freshness">
                <Clock3 size={15} aria-hidden="true" />
                {dateTime(result.freshness.checkedAt, locale)}
              </span>
            )}
          </div>}
          {isSearching && !pending && <button type="button" className="text-button discovery-back" onClick={() => { setResult(null); setError(null); setLocalFilters(defaultDiscoveryFilters); setSearchPage(1); }}>
            {t("Quay lại danh mục sự kiện", "Back to event catalog")}
          </button>}
          {pending ? (
            <Busy label={t("Đang tìm sự kiện…", "Finding events…")} />
          ) : error ? (
            <ErrorNotice context="search" error={error} onRetry={() => void search()} />
          ) : result ? (
            <>
              <Warnings warnings={result.warnings} />
              {result.events.length > 0 && result.freshness.stale && (
                <div className="notice caution" role="status">
                  {t(
                    "Dữ liệu có thể đã cũ. Xác minh lại trước khi đi.",
                    "Data may be stale. Recheck before traveling.",
                  )}
                </div>
              )}
              {result.events.length ? (
                <>
                  <DiscoveryControls value={localFilters} scope="result" onChange={value => {setLocalFilters(value); setSearchPage(1);}} />
                  <p className="discovery-result-count" role="status">{filtered.length}/{result.events.length} {t("sự kiện phù hợp trong kết quả đã nhận", "matching events in returned results")}</p>
                  {showing.length ? <div className="event-grid">
                    {showing.map(event => <EventCard key={event.id} event={event} persistedEventIds={result.persistedEventIds}
                      stale={result.freshness.stale} discovery={{now, offer: selectedDiscoveryOffer(event, localFilters, now, result.freshness.stale, through)}} />)}
                  </div> : <Empty title={t("Không có kết quả theo bộ lọc", "No results match the refinements")}
                    description={t("Đổi bộ lọc để xem lại các sự kiện đã nhận.", "Change refinements to see the returned events.")}
                    action={<button className="button secondary" type="button" onClick={() => {setLocalFilters(defaultDiscoveryFilters); setSearchPage(1);}}>{t("Đặt lại lọc", "Reset refinements")}</button>} />}
                  <DiscoveryPager page={visiblePage} pages={maxPages} change={setSearchPage} />
                </>
              ) : result.discoveryLeads?.length ? null : (
                <Empty
                  title={t(
                    "Chưa tìm được sự kiện có đủ thông tin xác minh",
                    "No verifiable events found",
                  )}
                  description={t(
                    "Thử tên nghệ sĩ, thành phố hoặc khoảng ngày khác. Không có kết quả xác minh không đồng nghĩa với không có sự kiện.",
                    "Try another artist, city or date range. Lack of verified results does not mean no events exist.",
                  )}
                />
              )}
              {!!result.discoveryLeads?.length && (
                <section className="sources" aria-label={t("Liên kết sự kiện chưa xác minh", "Unverified event links")}>
                  <h3>{t("Liên kết sự kiện chưa xác minh", "Unverified event links")}</h3>
                  <p className="muted">{t("Kết quả do nguồn tìm kiếm trả về. Chưa xác nhận lịch diễn, địa điểm, giá hoặc tình trạng vé; không phải sự kiện đã lưu.", "Search-provider results only. Dates, venues, prices and ticket availability are not confirmed; these are not saved events.")}</p>
                  <div className="source-list">
                    {result.discoveryLeads.map(lead => {
                      const url = safeUrl(lead.url);
                      return url ? <article className="source-card" key={lead.url}>
                        <span className="source-kind">{t("Chưa xác minh", "Unverified")}</span>
                        <h4><a className="source-link" href={url} target="_blank" rel="noopener noreferrer">{lead.title}</a></h4>
                        <p>{lead.snippet}</p>
                        <small className="muted">{new URL(url).hostname} · {dateTime(lead.retrievedAt,locale)}</small>
                      </article> : null;
                    })}
                  </div>
                </section>
              )}
              <Sources evidence={result.evidence} />
            </>
          ) : (
            <DiscoveryCatalog />
          )}
        </section>
        <aside className="aside-stack">
          <div className="helper-card">
            <div className="helper-icon">
              <Sparkles size={24} aria-hidden="true" />
            </div>
            <h3>{t("Tìm đúng thứ bạn cần", "Find what fits you")}</h3>
            <p>
              {t(
                "Hỏi AI về chi phí, nguồn đăng ký và nhu cầu tiếp cận.",
                "Ask AI about costs, registration sources and accessibility needs.",
              )}
            </p>
            <Link href="/assistant" className="button primary">
              {t("Mở trợ lý AI", "Open AI assistant")}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
          <div className="panel compact">
            <Wallet className="accent-icon" size={26} aria-hidden="true" />
            <h3>{t("Mỗi chuyến đi đáng giá", "Make every trip count")}</h3>
            <p className="muted">
              {t(
                "Ước tính tổng chi phí và so sánh với ngân sách của bạn.",
                "Estimate your total cost and compare against your budget.",
              )}
            </p>
            <Link href="/planner" className="text-button">
              {t("Lập ngân sách", "Plan a budget")}{" "}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <div className="trust-note">
            <ShieldCheck size={20} aria-hidden="true" />
            <p>
              {t(
                "Trạng thái vé có thể thay đổi. Kiểm tra nguồn chính thức trước khi đăng ký hoặc di chuyển.",
                "Ticket status can change. Check the official source before registering or traveling.",
              )}
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
