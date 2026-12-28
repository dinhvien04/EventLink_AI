"use client";
import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { apiRequest } from "@/lib/api";
import {
  concertHistoryPath,
  isConcertHistoryFor,
  type ConcertHistory,
} from "@/lib/concerts";
import {
  hasHistoricalPriceEvidence,
  summarizeConcertHistory,
} from "@/lib/concert-trend";
import { dateTime, money } from "@/lib/format";
import { Busy, ErrorNotice, Sources, TicketBadge } from "./common";

export function ConcertHistoryView({
  eventId,
  offerId,
  category,
}: {
  eventId: string;
  offerId: string;
  category: string;
}) {
  const { locale, t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "success"; data: ConcertHistory }
    | { kind: "error"; error: unknown }
  >({ kind: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(
      concertHistoryPath(eventId, offerId),
      isConcertHistoryFor(eventId, offerId),
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setState({ kind: "success", data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ kind: "error", error });
      });
    return () => controller.abort();
  }, [eventId, offerId, attempt]);
  const trends =
    state.kind === "success"
      ? summarizeConcertHistory(state.data.observations)
      : [];
  return (
    <section className="concert-history">
      <h3>
        <Clock3 size={19} aria-hidden="true" />{" "}
        {t("Lịch sử giá & trạng thái vé", "Price & status history")} ·{" "}
        {category}
      </h3>
      <p className="muted">
        {t(
          "Quan sát lịch sử từ nguồn; không xác nhận giá hay tồn vé hiện tại.",
          "Historical source observations; not confirmation of current prices or inventory.",
        )}
      </p>
      {state.kind === "loading" ? (
        <Busy />
      ) : state.kind === "error" ? (
        <ErrorNotice
          error={state.error}
          onRetry={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        />
      ) : state.data.observations.length === 0 ? (
        <p>
          {t(
            "Chưa có quan sát lịch sử cho loại vé này.",
            "No historical observations for this ticket type.",
          )}
        </p>
      ) : (
        <>
          <div className="concert-trend">
            <h4>
              {t("Tóm tắt biến động giá đã ghi nhận", "Recorded price trend")}
            </h4>
            <p className="muted">
              {t(
                "Chỉ so sánh hai quan sát giá đơn có nguồn, liền nhau, cùng loại vé và tiền tệ. Không nối qua khoảng thiếu giá hoặc giá theo khoảng.",
                "Compares only adjacent evidenced exact prices for this ticket and currency. Missing or ranged prices break comparisons.",
              )}
            </p>
            {trends.length === 0 ? (
              <p>
                {t(
                  "Chưa có giá và tiền tệ xác định để so sánh.",
                  "No known price and currency to compare.",
                )}
              </p>
            ) : (
              <ul className="concert-trend-list">
                {trends.map(({ currency, latest, previous }) => (
                  <li key={currency}>
                    <strong>{currency}</strong>
                    {!latest ? (
                      <p>
                        {t(
                          "Giá đơn gần nhất chưa rõ hoặc không đủ căn cứ.",
                          "Latest exact price unknown or unsupported.",
                        )}
                      </p>
                    ) : (
                      <>
                        <div className="concert-trend-points">
                          {previous && (
                            <div>
                              <small>{dateTime(previous.at, locale)}</small>
                              <strong>
                                {money(previous.amount, currency, locale)}
                              </strong>
                            </div>
                          )}
                          {previous && <span aria-hidden="true">→</span>}
                          <div>
                            <small>{dateTime(latest.at, locale)}</small>
                            <strong>
                              {money(latest.amount, currency, locale)}
                            </strong>
                          </div>
                        </div>
                        <p>
                          {previous
                            ? latest.amount > previous.amount
                              ? t(
                                  "Tăng giữa hai quan sát",
                                  "Increased between observations",
                                )
                              : latest.amount < previous.amount
                                ? t(
                                    "Giảm giữa hai quan sát",
                                    "Decreased between observations",
                                  )
                                : t(
                                    "Không đổi giữa hai quan sát",
                                    "Unchanged between observations",
                                  )
                            : t(
                                "Không có cặp quan sát liền nhau để so sánh.",
                                "No adjacent comparable observations.",
                              )}
                        </p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <table
            className="concert-history-table"
            aria-label={t(
              "Quan sát giá và trạng thái theo thời gian",
              "Chronological price and status observations",
            )}
          >
            <thead>
              <tr>
                <th scope="col">{t("Thời điểm", "Observed at")}</th>
                <th scope="col">
                  {t("Giá, trạng thái & nguồn", "Price, status & source")}
                </th>
              </tr>
            </thead>
            <tbody>
              {state.data.observations.map((o, index) => (
                <tr key={o.observedAt + ":" + index}>
                  <td>
                    <time dateTime={o.observedAt}>
                      {dateTime(o.observedAt, locale)}
                    </time>
                  </td>
                  <td>
                    <div className="concert-history-value">
                      <strong>
                        {o.priceMin === null ||
                        !o.currency ||
                        !hasHistoricalPriceEvidence(o)
                          ? t("Chưa rõ giá", "Price unknown")
                          : o.priceMax === null
                            ? t("Từ ", "From ") +
                              money(o.priceMin, o.currency, locale)
                            : o.priceMax === o.priceMin
                              ? money(o.priceMin, o.currency, locale)
                              : money(o.priceMin, o.currency, locale) +
                                " – " +
                                money(o.priceMax, o.currency, locale)}
                      </strong>
                      <span>
                        {t("Trước đây", "Historical")} ·{" "}
                        <TicketBadge status={o.status} />
                      </span>
                    </div>
                    <details className="trace">
                      <summary>
                        {t("Nguồn quan sát", "Observation sources")}
                      </summary>
                      <Sources evidence={o.evidence} />
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
