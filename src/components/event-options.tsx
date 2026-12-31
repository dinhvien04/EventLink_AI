"use client";
import { useState } from "react";
import Link from "next/link";
import { MapPinned, Wallet, Copy } from "lucide-react";
import type { Event } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { observationClock } from "@/lib/concert-clock";
import { discoveryOffers } from "@/lib/discovery";
import { dateTime } from "@/lib/format";
import { OfferPrice } from "./common";

export function CopyAnswer({ answer }: { answer: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(answer);
      setState("copied");
    } catch {
      setState("error");
    }
  }
  return (
    <button
      type="button"
      className="copy-answer"
      aria-live="polite"
      onClick={copy}
    >
      <Copy size={15} aria-hidden="true" />
      {state === "error"
        ? t("Hãy chọn và sao chép thủ công", "Select and copy manually")
        : state === "copied"
          ? t("Đã sao chép", "Copied")
          : t("Sao chép câu trả lời", "Copy answer")}
    </button>
  );
}

export function EventRoutes({ event }: { event: Event }) {
  const { t } = useI18n();
  const query = "?eventId=" + encodeURIComponent(event.id);
  return (
    <div className="event-routes">
      <Link prefetch={false} href={"/map" + query}>
        <MapPinned size={15} aria-hidden="true" />
        {t("Xem bản đồ", "View map")}
      </Link>
      <Link prefetch={false} href={"/planner" + query}>
        <Wallet size={15} aria-hidden="true" />
        {t("Lập ngân sách", "Plan budget")}
      </Link>
    </div>
  );
}

export function CompareEvents({
  events,
  now,
}: {
  events: Event[];
  now: number;
}) {
  const { locale, t } = useI18n();
  if (events.length < 2) return null;
  return (
    <details className="compare-events">
      <summary>
        {t("So sánh sự kiện", "Compare events")} ({events.length})
      </summary>
      <div>
        {events.map((event) => {
          const offers = discoveryOffers(
            event,
            now,
            false,
            observationClock(now),
          ).filter((o) => o.priceMin !== null);
          return (
            <section key={event.id}>
              <h3>{event.title}</h3>
              <span>{dateTime(event.startsAt, locale)}</span>
              <span>
                {[event.venue, event.city].filter(Boolean).join(" · ") ||
                  t("Chưa rõ địa điểm", "Location unknown")}
              </span>
              {offers.length ? (
                offers.map((o) => (
                  <b key={o.id}>
                    {o.category} · <OfferPrice offer={o} />
                  </b>
                ))
              ) : (
                <b>{t("Chưa xác minh giá", "Price unverified")}</b>
              )}
            </section>
          );
        })}
      </div>
    </details>
  );
}
