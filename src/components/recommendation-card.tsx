"use client";

import Link from "next/link";
import { useState } from "react";
import { Bookmark, CalendarDays, MapPin, Ticket, Wallet } from "lucide-react";
import { API_PATHS } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { apiRequest, ApiRequestError, jsonBody } from "@/lib/api";
import { cacheEvents } from "@/lib/event-cache";
import { categoryLabel } from "@/lib/event-labels";
import { dateTime } from "@/lib/format";
import type { Preferences } from "@/lib/preferences";
import type { PickResult } from "@/lib/recommendations";
import { isWatchResponse } from "@/lib/validate";
import { ErrorNotice, OfferPrice, SourceLink } from "./common";
import styles from "./personalization.module.css";

function Watch({ id }: { id: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "confirm" | "saving" | "saved">(
    "idle",
  );
  const [error, setError] = useState<unknown>(null);
  async function save() {
    if (state !== "confirm") return;
    setState("saving");
    setError(null);
    try {
      const { watch } = await apiRequest(
        API_PATHS.watchlist,
        isWatchResponse,
        jsonBody({ eventId: id, consent: true }),
      );
      if (!watch.enabled || watch.eventId !== id)
        throw new ApiRequestError("INVALID_RESPONSE", 200);
      setState("saved");
    } catch (err) {
      setState("confirm");
      setError(err);
    }
  }
  if (state === "saved")
    return (
      <Link className="text-button" href="/watchlist">
        {t("Đang theo dõi", "Watching")}
      </Link>
    );
  return (
    <>
      <button
        type="button"
        className="button secondary small"
        disabled={state === "saving"}
        onClick={() => (state === "idle" ? setState("confirm") : void save())}
      >
        <Bookmark size={15} />
        {state === "idle"
          ? t("Theo dõi", "Watch")
          : state === "saving"
            ? t("Đang lưu…", "Saving…")
            : t("Đồng ý lưu theo dõi", "Confirm watch")}
      </button>
      {state === "confirm" && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setState("idle");
            setError(null);
          }}
        >
          {t("Hủy", "Cancel")}
        </button>
      )}
      {Boolean(error) && <ErrorNotice error={error} />}
    </>
  );
}

export function RecommendationCard({
  pick,
  prefs,
  onAsk,
}: {
  pick: PickResult;
  prefs: Preferences;
  onAsk?: () => void;
}) {
  const { t, locale } = useI18n();
  const { event, source, priceSource, accessSource, offer } = pick;
  const id = encodeURIComponent(event.id);
  const details = "/events/" + id;
  const rememberEvent = () => cacheEvents([event]);
  const reasons = [
    prefs.city.trim() && event.city,
    prefs.categories.length > 0 && categoryLabel(event.category, locale),
    prefs.time !== "any" && t("đúng khung thời gian", "fits your schedule"),
    prefs.budget && t("trong ngân sách", "within budget"),
    prefs.admission === "free" && t("có vé miễn phí", "free admission"),
    prefs.admission === "paid" && t("có vé trả phí", "paid admission"),
    accessSource && t("có thông tin tiếp cận", "access details provided"),
  ].filter(Boolean);
  const sources = new Set([source.url, priceSource?.url, accessSource?.url]);
  return (
    <article className={styles.card}>
      <div className={styles.meta}>
        {pick.origin === "assistant" ? "AI" : t("Danh mục", "Catalog")} ·{" "}
        {categoryLabel(event.category, locale)}
      </div>
      <h3>{event.title}</h3>
      <p className={styles.reason}>
        {reasons.length
          ? t("Phù hợp vì ", "Matches ") + reasons.join(" · ")
          : t(
              "Có lịch công bố và nguồn để đối chiếu.",
              "Published schedule with a source you can check.",
            )}
      </p>
      <div className={styles.facts}>
        <span>
          <CalendarDays size={16} />
          {dateTime(event.startsAt, locale)} (UTC+7)
        </span>
        <span>
          <MapPin size={16} />
          {[event.venue || t("Chưa rõ địa điểm", "Venue unknown"), event.city]
            .filter(Boolean)
            .join(", ")}
        </span>
        <span>
          <Ticket size={16} />
          {offer ? (
            <OfferPrice offer={offer} />
          ) : (
            t("Chưa rõ giá", "Price unknown")
          )}
        </span>
      </div>
      {accessSource && <p>{event.accessibility.details}</p>}
      <div className={styles.actions}>
        {[...sources].map(
          (url) =>
            url && (
              <SourceLink key={url} url={url}>
                {t("Nguồn", "Source")} · {new URL(url).hostname}
              </SourceLink>
            ),
        )}
      </div>
      <div className={styles.actions}>
        <Link
          className="button primary small"
          href={details}
          onClick={rememberEvent}
        >
          {t("Chi tiết", "Details")}
        </Link>
        {pick.persisted ? (
          <Watch id={event.id} />
        ) : (
          <Link href={details} className="text-button" onClick={rememberEvent}>
            {t("Kiểm tra để theo dõi", "Check before watching")}
          </Link>
        )}
        <Link
          className="button secondary small"
          href={"/planner?eventId=" + id}
          onClick={rememberEvent}
        >
          <Wallet size={15} />
          {t("Lập ngân sách", "Plan costs")}
        </Link>
        {onAsk && (
          <button type="button" className="text-button" onClick={onAsk}>
            {t("Hỏi thêm", "Ask about this")}
          </button>
        )}
      </div>
    </article>
  );
}
