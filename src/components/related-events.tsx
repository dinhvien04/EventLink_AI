"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CatalogSearchResponse, Event } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { catalogPage, scheduleState } from "@/lib/event-map";
import { dateTime } from "@/lib/format";
import { Busy, ErrorNotice } from "./common";
import styles from "./map/map.module.css";

const titleKey = (s: string) =>
  s.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");

export function RelatedEvents({ event, now }: { event: Event; now: number }) {
  const { locale, t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<Event[]>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const query = new URLSearchParams({ categories: event.category });
      const rows = new Map<string, Event>();
      const cursors = new Set<string>();
      for (let i = 0; i < 3; i++) {
        const page: CatalogSearchResponse = await catalogPage(query, signal);
        if (signal.aborted) return;
        for (const e of page.events) {
          if (
            e.id !== event.id &&
            e.category === event.category &&
            e.startsAt &&
            Number.isFinite(Date.parse(e.startsAt))
          )
            rows.set(e.id, e);
        }
        if (!page.nextCursor || cursors.has(page.nextCursor)) break;
        query.set("cursor", page.nextCursor);
        cursors.add(page.nextCursor);
      }
      setData([...rows.values()]);
    }
    void load().catch((e) => {
      if (!signal.aborted) setError(e);
    });
    return () => controller.abort();
  }, [attempt, event]);
  const upcoming = (data ?? []).filter((e) => !scheduleState(e, now));
  const title = titleKey(event.title);
  const other = upcoming.filter(
    (e) =>
      titleKey(e.title) === title &&
      e.startsAt !== event.startsAt &&
      (!event.organizer ||
        !e.organizer ||
        titleKey(e.organizer) === titleKey(event.organizer)),
  );
  const similar = upcoming
    .filter((e) => titleKey(e.title) !== title)
    .sort(
      (a, b) => Number(b.city === event.city) - Number(a.city === event.city),
    );
  function show(rows: Event[], heading: string) {
    return (
      rows.length > 0 && (
        <div>
          <h3>{heading}</h3>
          {rows.slice(0, 4).map((e) => (
            <Link
              prefetch={false}
              key={e.id}
              href={"/events/" + encodeURIComponent(e.id)}
            >
              <strong>{e.title}</strong>
              <span className="muted">
                {[dateTime(e.startsAt, locale) + " (UTC+7)", e.venue, e.city]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </Link>
          ))}
        </div>
      )
    );
  }
  return (
    <section className={"panel " + styles.related}>
      <h2>{t("Khám phá thêm", "More to explore")}</h2>
      {!attempt ? (
        <button className="button secondary" onClick={() => setAttempt(1)}>
          {t("Xem lịch liên quan", "Find related events")}
        </button>
      ) : error ? (
        <ErrorNotice
          error={error}
          onRetry={() => {
            setError(undefined);
            setAttempt((n) => n + 1);
          }}
        />
      ) : !data ? (
        <Busy />
      ) : (
        <>
          {show(other, t("Các suất khác", "Other dates"))}
          {show(similar, t("Sự kiện tương tự", "Similar events"))}
          {!other.length && !similar.length && (
            <p className="muted">
              {t(
                "Chưa thấy lịch phù hợp trong các sự kiện đã kiểm tra.",
                "No related schedules in the events checked.",
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
