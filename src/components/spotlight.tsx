"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { ArrowRight, AudioLines, CalendarDays, MapPin } from "lucide-react";
import type { Event } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { eventArtwork } from "@/lib/event-artwork";
import { categoryLabel } from "@/lib/event-labels";
import { dateTime } from "@/lib/format";
import styles from "./spotlight.module.css";

export { AssistantSpot } from "./orb";

function useRecordMotion(lowData: boolean) {
  const frame = useRef<HTMLElement>(null);
  const sleeve = useRef<HTMLDivElement>(null);
  const record = useRef<HTMLDivElement>(null);
  const label = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const section = frame.current;
    const cover = sleeve.current;
    const disc = record.current;
    const sticker = label.current;
    if (lowData || !section || !cover || !disc || !sticker) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let active = false;
    let raf = 0;
    let dx = 0;
    let dy = 0;
    const reset = () => {
      for (const el of [cover, disc, sticker])
        el.style.removeProperty("transform");
    };
    const paint = () => {
      raf = 0;
      if (reduced.matches) return reset();
      const { top, height } = section.getBoundingClientRect();
      const raw = Math.max(
        0,
        Math.min(1, (innerHeight - top) / (innerHeight + height)),
      );
      const t = Math.min(1, Math.max(0, (raw - 0.04) / 0.5));
      const p = t * t * (3 - 2 * t);
      const slide = section.matches(":focus-within") ? 1 : p;
      cover.style.transform = `rotateY(${(p - 1) * 27 + dx * 7}deg) rotateX(${(1 - p) * 10 - dy * 7}deg) rotateZ(${-11 + p * 6 + dx * 2}deg)`;
      disc.style.transform = `translateX(${8 + slide * 62 + dx * 4}%)`;
      sticker.style.transform = `rotate(${raw * 265 - 144 + dx * 25}deg)`;
    };
    const tick = () => {
      if (active && !raf && !reduced.matches)
        raf = requestAnimationFrame(paint);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        active = entry.isIntersecting;
        tick();
      },
      { rootMargin: "80px" },
    );
    observer.observe(section);
    const abort = new AbortController();
    const opts = { signal: abort.signal, passive: true };
    section.addEventListener(
      "pointermove",
      (e) => {
        if (reduced.matches || e.pointerType !== "mouse") return;
        const rect = section.getBoundingClientRect();
        dx = (e.clientX - rect.left) / rect.width - 0.5;
        dy = (e.clientY - rect.top) / rect.height - 0.5;
        tick();
      },
      opts,
    );
    section.addEventListener(
      "pointerleave",
      () => {
        dx = dy = 0;
        tick();
      },
      opts,
    );
    section.addEventListener("focusin", tick, opts);
    section.addEventListener("focusout", tick, opts);
    reduced.addEventListener(
      "change",
      () => (reduced.matches ? reset() : tick()),
      opts,
    );
    window.addEventListener("scroll", tick, opts);
    window.addEventListener("resize", tick, opts);
    return () => {
      observer.disconnect();
      abort.abort();
      cancelAnimationFrame(raf);
      reset();
    };
  }, [lowData]);
  return { frame, sleeve, record, label };
}

export function Spotlight({ event }: { event: Event }) {
  const { lowData, locale, t } = useI18n();
  const { frame, sleeve, record, label } = useRecordMotion(lowData);
  const id = useId();
  const words = event.title.trim().split(/\s+/);
  const split = words.length > 1 ? Math.ceil(words.length / 2) : 1;
  const title = words.slice(0, split).join(" ");
  const tail = words.slice(split).join(" ");
  const monogram =
    event.title
      .match(/[\p{L}\p{N}]+/gu)
      ?.slice(0, 2)
      .map((word) => [...word][0].toUpperCase()) ?? [];
  const hasTime =
    !!event.startsAt && Number.isFinite(Date.parse(event.startsAt));
  const stamp = hasTime
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
      })
        .format(new Date(event.startsAt!))
        .replace("/", ".")
    : "EL";
  const place = [event.venue, event.city].filter(Boolean).join(", ");
  const category = categoryLabel(event.category, locale);
  const action = t("Khám phá sự kiện", "Explore the event");

  return (
    <section className={styles.feature} ref={frame} aria-labelledby={id}>
      <Link
        className={styles.scene}
        href={"/events/" + encodeURIComponent(event.id) + "?from=discover"}
        data-art-link
        prefetch={false}
      >
        <div className={styles.copy}>
          <div className={styles.byline}>
            <span aria-hidden="true" />
            {t("Tiêu điểm", "Spotlight")} · {category}
          </div>
          <h2
            id={id}
            className={styles.title}
            data-scale={
              event.title.length > 55
                ? "long"
                : event.title.length > 24
                  ? "medium"
                  : "short"
            }
          >
            {title}
            {tail && (
              <>
                {" "}
                <em>{tail}</em>
              </>
            )}
          </h2>
        </div>
        {!lowData && (
          <figure className={styles.object}>
            <div className={styles.depth} ref={sleeve} aria-hidden="true">
              <div className={styles.vinyl} ref={record}>
                <div className={styles.ridges} />
                <svg className={styles.label} ref={label} viewBox="0 0 120 120">
                  <defs>
                    <path
                      id={id + "-loop"}
                      d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1 -86 0"
                    />
                  </defs>
                  <circle cx="60" cy="60" r="56" fill="var(--lime)" />
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth=".6"
                  />
                  <text fontWeight="700" fontSize="7" letterSpacing="1">
                    <textPath href={"#" + id + "-loop"} textLength="268">
                      {(
                        "EVENTLINK AI · " +
                        category.toUpperCase() +
                        " · "
                      ).repeat(2)}
                    </textPath>
                  </text>
                  <path
                    d="M46 30v9m7-13v17m7-22v26m7-20v14m7-10v7"
                    stroke="currentColor"
                    strokeWidth="3"
                    transform="rotate(11 60 35)"
                  />
                  <text
                    x="60"
                    y="84"
                    fontSize="12"
                    textAnchor="middle"
                    fontWeight="700"
                  >
                    {stamp}
                  </text>
                  <circle cx="60" cy="60" r="4" fill="currentColor" />
                </svg>
              </div>
              <div className={styles.cover}>
                <Image
                  src={eventArtwork(event)}
                  alt=""
                  width={836}
                  height={470}
                  unoptimized
                  loading="lazy"
                  data-event-art
                />
                <span className={styles.monogram}>
                  {monogram[0]}
                  <span>{monogram[1]}</span>
                </span>
                <span className={styles.matrix}>
                  {event.city ?? "EventLink AI"} · {stamp}
                </span>
                <AudioLines className={styles.press} />
              </div>
            </div>
            <figcaption>{t("Ảnh minh họa", "Illustrative image")}</figcaption>
          </figure>
        )}
        <div className={styles.info}>
          <div className={styles.meta}>
            <span>
              <CalendarDays aria-hidden="true" />
              {hasTime ? (
                <time dateTime={event.startsAt!}>
                  {dateTime(event.startsAt, locale)} (UTC+7)
                </time>
              ) : (
                t("Chưa rõ thời gian", "Time unknown")
              )}
            </span>
            <span>
              <MapPin aria-hidden="true" />
              {place || t("Chưa rõ địa điểm", "Venue unknown")}
            </span>
          </div>
          <span className={styles.cta}>
            {action}
            <ArrowRight aria-hidden="true" size={19} />
          </span>
        </div>
      </Link>
    </section>
  );
}
