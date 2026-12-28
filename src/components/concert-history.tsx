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
        <ol className="concert-history-list">
          {state.data.observations.map((o, index) => (
            <li key={o.observedAt + ":" + index}>
              <time dateTime={o.observedAt}>
                {dateTime(o.observedAt, locale)}
              </time>
              <div className="concert-history-value">
                <strong>
                  {o.priceMin === null || !o.currency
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
                <summary>{t("Nguồn quan sát", "Observation sources")}</summary>
                <Sources evidence={o.evidence} />
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
