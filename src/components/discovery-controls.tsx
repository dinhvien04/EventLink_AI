"use client";
import { useId } from "react";
import { ShieldCheck, ShieldQuestion, Clock3, SlidersHorizontal, ChevronLeft, ChevronRight } from "lucide-react";
import type { Event } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { observationClock } from "@/lib/concert-clock";
import { dateTime, safeUrl, ticketLabels } from "@/lib/format";
import { defaultDiscoveryFilters, eventSourceState, latestSource, type DiscoveryFilters } from "@/lib/discovery";

export function DiscoverySource({ event, now, stale = false }: { event: Event; now: number; stale?: boolean }) {
  const { t, locale } = useI18n();
  const through = observationClock(now);
  const state = eventSourceState(event, now, stale, through);
  const source = latestSource(event, through);
  const url = state === "unverified" ? safeUrl(source?.url) : safeUrl(event.officialUrl);
  const Icon = state === "verified" ? ShieldCheck : state === "older" ? Clock3 : ShieldQuestion;
  return <div className="discovery-source">
    <span className={"discovery-proof proof-" + state}>
      <Icon size={15} aria-hidden="true" />
      {state === "verified" ? t("Nguồn sự kiện đã xác minh", "Event source verified") :
        state === "older" ? t("Nguồn đã cũ", "Older source evidence") :
        event.evidence.some(e => e.sourceType === "secondary" && e.claim === "event_identity")
          ? t("Lịch từ báo chí · chưa xác nhận vé", "Reported schedule · tickets unconfirmed")
          : event.evidence.some(e => e.claim === "discovery_listing")
          ? t("Lịch đăng công khai · chưa xác minh", "Published listing · unverified")
          : t("Nguồn sự kiện chưa xác minh", "Event source unverified")}
    </span>
    <small>{t("Quan sát nguồn gần nhất", "Latest source observation")}: {dateTime(source?.retrievedAt, locale)}</small>
    {url && <a className="discovery-source-link" href={url} target="_blank" rel="noopener noreferrer">
      {t("Mở nguồn", "Open source")}: {new URL(url).hostname}
    </a>}
  </div>;
}

export function DiscoveryControls({ value, onChange, scope, chronological = false }: {
  value: DiscoveryFilters; onChange: (value: DiscoveryFilters) => void; scope: "page" | "result"; chronological?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  return <fieldset className="discovery-refine">
    <legend><SlidersHorizontal size={17} aria-hidden="true" /> {scope === "page" ? t("Lọc trên trang hiện tại", "Filter this page") : t("Lọc kết quả đã nhận", "Filter returned results")}</legend>
    <div className="discovery-refine-grid">
      <label className="field"><span id={id+"-source"}>{t("Nguồn sự kiện", "Event source")}</span>
        <select aria-labelledby={id+"-source"} value={value.source} onChange={e => onChange({ ...value, source: e.target.value as DiscoveryFilters["source"] })}>
          <option value="all">{t("Tất cả", "All")}</option>
          <option value="verified">{t("Đã xác minh nguồn", "Verified source")}</option>
          <option value="older">{t("Nguồn đã cũ", "Older evidence")}</option>
          <option value="unverified">{t("Chưa xác minh", "Unverified")}</option>
        </select>
      </label>
      <label className="field"><span id={id+"-ticket"}>{t("Tình trạng vé", "Ticket status")}</span>
        <select aria-labelledby={id+"-ticket"} value={value.ticket} onChange={e => onChange({ ...value, ticket: e.target.value as DiscoveryFilters["ticket"] })}>
          <option value="all">{t("Tất cả", "All")}</option>
          {Object.entries(ticketLabels).map(([key,[vi,en]]) => <option key={key} value={key}>{t(vi,en)}</option>)}
        </select>
      </label>
      <label className="field"><span id={id+"-budget"}>{t("Ngân sách vé (VND)", "Ticket budget (VND)")}</span>
        <select aria-labelledby={id+"-budget"} value={value.budget} onChange={e => onChange({ ...value, budget: e.target.value })}>
          <option value="">{t("Tất cả giá", "Any price")}</option>
          <option value="0">{t("Miễn phí đã có giá", "Known free admission")}</option>
          {[100000, 300000, 500000, 1000000, 2000000].map(n => <option key={n} value={n}>{t("Tối đa", "Up to")} {n.toLocaleString(t("vi-VN", "en-US"))} ₫</option>)}
        </select>
      </label>
      {!chronological && <label className="field"><span id={id+"-sort"}>{t("Sắp xếp", "Sort")}</span>
        <select aria-labelledby={id+"-sort"} value={value.sort} onChange={e => onChange({ ...value, sort: e.target.value as DiscoveryFilters["sort"] })}>
          <option value="default">{t("Thứ tự máy chủ", "Server order")}</option>
          <option value="soon">{t("Lịch gần nhất", "Earliest date")}</option>
          <option value="observed">{t("Nguồn cập nhật gần đây", "Recently observed")}</option>
          <option value="price">{t("Giá VND thấp trước", "Lowest VND price")}</option>
        </select>
      </label>}
    </div>
    <div className="discovery-refine-footer">
      <small>{t("Ngân sách và trạng thái vé phải khớp cùng một hạng vé. Giá chưa rõ hoặc ngoại tệ không tính vào ngân sách. Xác minh nguồn không đồng nghĩa còn vé.", "Budget and status must match the same ticket category. Unknown or foreign-currency prices do not count toward the budget. Source verification does not confirm inventory.")}</small>
      <button type="button" className="text-button" onClick={() => onChange(defaultDiscoveryFilters)}>{t("Đặt lại lọc", "Reset refinements")}</button>
    </div>
  </fieldset>;
}
export function DiscoveryPager({ page, pages, change }: { page: number; pages: number; change: (page: number) => void }) {
  const { t } = useI18n();
  if (pages <= 1) return null;
  return <nav className="concert-pagination" aria-label={t("Phân trang kết quả tìm kiếm", "Search result pagination")}>
    <button type="button" className="button secondary" disabled={page <= 1} onClick={() => change(page - 1)}><ChevronLeft size={18} aria-hidden="true" />{t("Trang trước", "Previous")}</button>
    <span role="status">{t("Trang", "Page")} {page}/{pages}</span>
    <button type="button" className="button secondary" disabled={page >= pages} onClick={() => change(page + 1)}>{t("Trang tiếp", "Next")}<ChevronRight size={18} aria-hidden="true" /></button>
  </nav>;
}
