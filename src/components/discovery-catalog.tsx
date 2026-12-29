"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, MapPin, ArrowRight, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { apiRequest, ApiRequestError } from "@/lib/api";
import { concertPath, isConcertPage, type ConcertPage } from "@/lib/concerts";
import type { CatalogSearchResponse } from "@/contracts/eventlink";
import { isSearch } from "@/lib/validate";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { dateTime } from "@/lib/format";
import { discoveryOffers } from "@/lib/discovery";
import { isDiscoveryVisible } from "@/lib/event-lifecycle";
import { Busy, Empty, ErrorNotice, TicketBadge, OfferPrice } from "./common";
import { DiscoverySource } from "./discovery-controls";

type State = { kind: "loading" } | { kind: "error"; error: unknown } | { kind: "success"; data: ConcertPage; allCategories: boolean };
export function DiscoveryCatalog() {
  const { t, locale } = useI18n();
  const now = useConcertClock();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const catalog = await apiRequest("/api/catalog/events?limit=6", (data): data is CatalogSearchResponse => isSearch(data) && data.events.length <= 6 && ("nextCursor" in data) && (data.nextCursor === null || typeof data.nextCursor === "string"), {signal:controller.signal});
        return {allCategories:true, data:{items:catalog.events.map(event=>({event,artistNames:[],onSaleAt:null,lastSyncedAt:event.evidence.map(e=>e.retrievedAt).sort().at(-1)??null})),nextCursor:catalog.nextCursor,lastSuccessfulSyncAt:catalog.freshness.checkedAt}};
      } catch(error) {
        if(controller.signal.aborted || !(error instanceof ApiRequestError) || ![404,503].includes(error.status))throw error;
        const data=await apiRequest(concertPath({keyword:"",city:"",from:"",to:""},null,6),(value):value is ConcertPage=>isConcertPage(value)&&value.items.length<=6,{signal:controller.signal});
        return {allCategories:false,data};
      }
    };
    load().then(({data,allCategories}) => { if (!controller.signal.aborted) setState({ kind: "success", data, allCategories }); })
      .catch(error => { if (!controller.signal.aborted) setState({ kind: "error", error }); });
    return () => controller.abort();
  }, [revision]);
  const refresh = () => { setState({ kind: "loading" }); setRevision(v => v + 1); };
  const data = state.kind === "success" ? {...state.data,items:state.data.items.filter(({event})=>isDiscoveryVisible(event,observationClock(now)))} : null;
  const all = state.kind === "success" && state.allCategories;
  return <section className="discovery-catalog" aria-label={all?t("Danh mục sự kiện đã lưu","Saved event catalog"):t("Danh mục concert đã lưu", "Saved concert catalog")} aria-busy={state.kind === "loading"}>
    <div className="section-heading">
      <div>
        <h2>{all?t("Sự kiện trong danh mục","Events in the catalog"):t("Concert trong danh mục", "Concerts in the catalog")}</h2>
        <p>{t("Đọc danh mục máy chủ, không tự tìm kiếm trên web.", "Read the server catalog without automatic web search.")}</p>
      </div>
      <button className="button secondary small" type="button" disabled={state.kind === "loading"} onClick={refresh}><RefreshCw size={16} aria-hidden="true" />{t("Làm mới", "Refresh")}</button>
    </div>
    {state.kind === "loading" ? <Busy label={t("Đang tải danh mục…", "Loading catalog…")} />
      : state.kind === "error" ? <ErrorNotice error={state.error} onRetry={refresh} />
      : data && <>
        <small className="muted" role="status">{all?t("Bằng chứng gần nhất","Latest evidence"):t("Đồng bộ thành công gần nhất", "Last successful sync")}: {dateTime(data.lastSuccessfulSyncAt, locale)}</small>
        {data.items.length ? <div className="discovery-catalog-list">
          {data.items.map(({ event, artistNames, lastSyncedAt }) => {
            const offer = discoveryOffers(event, now, false, observationClock(now))[0];
            return <article className="discovery-catalog-row" key={event.id}>
              <div className="discovery-catalog-date"><CalendarDays size={20} aria-hidden="true" /><span>{dateTime(event.startsAt, locale, event.timezone ?? "Asia/Ho_Chi_Minh")}</span></div>
              <div className="discovery-catalog-main">
                <h3><Link href={"/events/" + encodeURIComponent(event.id)}>{event.title}</Link></h3>
                {!!artistNames?.length && <p className="muted">{artistNames.join(" · ")}</p>}
                <p className="discovery-location"><MapPin size={15} aria-hidden="true" />{[event.venue,event.city].filter(Boolean).join(", ") || t("Chưa rõ địa điểm", "Venue unknown")}</p>
                <DiscoverySource event={event} now={now} />
                <small className="muted">{all?t("Quan sát gần nhất","Last observed"):t("Đồng bộ sự kiện", "Event synced")}: {dateTime(lastSyncedAt, locale)}</small>
              </div>
              <div className="discovery-catalog-ticket">{offer && <small className="muted">{offer.category}</small>}<strong>{offer ? <OfferPrice offer={offer}/> : t("Chưa rõ giá", "Price unknown")}</strong><TicketBadge status={offer?.status ?? "UNKNOWN"}/><Link className="button secondary small" href={"/events/" + encodeURIComponent(event.id)}>{all?t("Chi tiết sự kiện","Event details"):t("Chi tiết concert", "Concert details")}</Link></div>
            </article>;
          })}
        </div> : <Empty title={all?t("Chưa có sự kiện trong danh mục","No events in the catalog"):t("Chưa có concert trong danh mục", "No concerts in the catalog")} description={t("Không có bản ghi không có nghĩa là không có sự kiện. Bạn có thể chủ động tìm kiếm ở trên.", "No records does not mean no events exist. You can explicitly search above.")} />}
        <small className="muted">{data.items.length} {all?t("sự kiện trên bản xem trước","events in this preview"):t("concert trên bản xem trước", "concerts in this preview")}{data.nextCursor ? t(" · Còn trang khác", " · More pages available") : ""}</small>
      </>}
    <Link className="button primary" href="/concerts">{t("Mở Concert Hub", "Open Concert Hub")}<ArrowRight size={17} aria-hidden="true" /></Link>
  </section>;
}
