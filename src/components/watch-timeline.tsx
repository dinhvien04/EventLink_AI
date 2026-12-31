"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  eventDetailPath,
  type Event,
  type WatchRecord,
} from "@/contracts/eventlink";
import { apiRequest } from "@/lib/api";
import { isEventDetailFor } from "@/lib/validate";
import { dateTime } from "@/lib/format";
import { scheduleState } from "@/lib/event-map";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { useI18n } from "@/i18n/locale";
import { EventSkeleton } from "./common";

const batchSize = 12;
function group(event: Event | null, now: number) {
  if (!event) return "missing";
  const state = scheduleState(event, now);
  if (state) return state;
  if (!event.startsAt || !Number.isFinite(Date.parse(event.startsAt)))
    return "missing";
  return Date.parse(event.startsAt) > now ? "soon" : "started";
}

// A watch has a polling time, not a show time. Only read schedules on request.
export function WatchTimeline({ records }: { records: WatchRecord[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const active = records.filter((r) => r.enabled).length;
  const titles = new Map(records.map((r) => [r.eventId, r.eventTitle]));
  return (
    <section className="watch-timeline panel">
      <header>
        <div>
          <h2>{t("Lịch cá nhân", "Personal timeline")}</h2>
          <p>
            {active} {t("đang theo dõi", "active")} · {records.length - active}{" "}
            {t("tạm dừng", "paused")}
          </p>
        </div>
        <button
          type="button"
          className="button secondary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open
            ? t("Ẩn lịch", "Hide timeline")
            : t("Xem lịch cá nhân", "Show timeline")}
        </button>
      </header>
      {open && (
        <Schedule key={JSON.stringify([...titles.keys()])} titles={titles} />
      )}
    </section>
  );
}
function Schedule({ titles }: { titles: Map<string, string> }) {
  const { locale, t } = useI18n();
  const now = observationClock(useConcertClock());
  const [details, setDetails] = useState(new Map<string, Event | null>());
  const [batch, setBatch] = useState(() =>
    Array.from(titles.keys()).slice(0, batchSize),
  );
  useEffect(() => {
    if (!batch.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    const queue = batch.slice();
    async function worker() {
      while (queue.length && !signal.aborted) {
        const id = queue.shift()!;
        const result = await apiRequest(
          eventDetailPath(id),
          isEventDetailFor(id),
          { signal },
          8000,
        ).catch(() => null);
        if (!signal.aborted)
          setDetails((old) => new Map(old).set(id, result?.event ?? null));
      }
    }
    void Promise.all(
      Array.from({ length: Math.min(3, queue.length) }, worker),
    ).then(() => {
      if (!signal.aborted) setBatch([]);
    });
    return () => controller.abort();
  }, [batch]);
  const labels = {
    soon: t("Sắp diễn ra", "Upcoming"),
    started: t("Đã qua giờ bắt đầu", "Start time passed"),
    postponed: t("Đã hoãn", "Postponed"),
    cancelled: t("Đã hủy", "Cancelled"),
    ended: t("Đã kết thúc", "Ended"),
    past: t("Đã qua ngày, chưa rõ giờ kết thúc", "Past date, end time unknown"),
    missing: t("Chưa rõ lịch", "Schedule unknown"),
  };
  const remaining = [...titles.keys()].filter((id) => !details.has(id));
  const failed = [...details.keys()].filter((id) => !details.get(id));
  const rows = [...details]
    .map(([id, event]) => ({
      id,
      when: event?.startsAt ?? null,
      group: group(event, now),
    }))
    .sort((a, b) => Date.parse(a.when || "") - Date.parse(b.when || ""));
  return (
    <>
      {Object.entries(labels).map(([key, label]) => {
        const items = rows.filter((r) => r.group === key);
        if (!items.length) return null;
        return (
          <section key={key}>
            <h3>{label}</h3>
            <ol>
              {items.map(({ id, when }) => {
                const minutes = Math.ceil(
                  (Date.parse(when || "") - now) / 60000,
                );
                return (
                  <li key={id}>
                    <Link
                      prefetch={false}
                      href={"/events/" + encodeURIComponent(id)}
                    >
                      {titles.get(id)}
                    </Link>
                    <span>{dateTime(when, locale)}</span>
                    {key === "soon" && (
                      <strong>
                        {t("Còn", "In")} {Math.floor(minutes / 1440)}
                        {t("n", "d")} {Math.floor(minutes / 60) % 24}
                        {t("g", "h")} {minutes % 60}
                        {t("p", "m")}
                      </strong>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      {batch.length > 0 ? (
        <EventSkeleton
          variant="more"
          label={t("Đang đọc lịch", "Loading schedules")}
        />
      ) : (
        <div className="action-row">
          {remaining.length > 0 && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setBatch(remaining.slice(0, batchSize))}
            >
              {t("Đọc thêm lịch", "Load more schedules")} ({remaining.length})
            </button>
          )}
          {failed.length > 0 && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setBatch(failed.slice(0, batchSize))}
            >
              {t("Thử lại lịch lỗi", "Retry unavailable schedules")} (
              {failed.length})
            </button>
          )}
        </div>
      )}
    </>
  );
}
