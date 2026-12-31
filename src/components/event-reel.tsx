"use client";
import { useRef, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import type { Event } from "@/contracts/eventlink";
import { eventArtwork } from "@/lib/event-artwork";
import { categoryLabel } from "@/lib/event-labels";
import { dateTime } from "@/lib/format";

export function EventReel({
  events,
  heading,
}: {
  events: Event[];
  heading?: string;
}) {
  const { t, locale } = useI18n();
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const art = new Set<string>();
  // Each illustration gets one spot on the rail. The full calendar retains every showtime.
  const picks = events.filter((event) => {
    const src = eventArtwork(event);
    if (!heading && art.has(src)) return false;
    art.add(src);
    return true;
  });
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft <= 2,
        end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      setEdges((old) =>
        old.start === start && old.end === end ? old : { start, end },
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [picks.length]);
  function move(direction: number) {
    const el = rail.current;
    if (el?.firstElementChild)
      el.scrollBy({
        left: direction * (el.firstElementChild.clientWidth + 20),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  if (picks.length < (heading ? 1 : 2)) return null;
  return (
    <section
      className="reel"
      aria-label={heading ?? t("Điểm hẹn sắp tới", "Coming up")}
    >
      <div className="reel-title">
        <h2>
          {heading ?? t("Sắp diễn ra", "Coming up")}
          <span>.</span>
        </h2>
        {!(edges.start && edges.end) && (
          <div>
            <button
              type="button"
              disabled={edges.start}
              onClick={() => move(-1)}
              aria-label={t("Cuộn sang trái", "Scroll left")}
            >
              <ArrowLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={edges.end}
              onClick={() => move(1)}
              aria-label={t("Cuộn sang phải", "Scroll right")}
            >
              <ArrowRight aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div ref={rail} className="reel-track">
        {picks.map((event) => (
          <Link
            key={event.id}
            prefetch={false}
            data-art-link
            href={"/events/" + encodeURIComponent(event.id) + "?from=discover"}
            className="reel-item"
            onPointerMove={(e) => {
              if (
                e.pointerType !== "mouse" ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                return;
              const box = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty(
                "--rx",
                (0.5 - (e.clientY - box.top) / box.height) * 9 + "deg",
              );
              e.currentTarget.style.setProperty(
                "--ry",
                ((e.clientX - box.left) / box.width - 0.5) * 12 + "deg",
              );
            }}
            onPointerLeave={(e) => {
              for (const key of ["--rx", "--ry"])
                e.currentTarget.style.removeProperty(key);
            }}
          >
            <div className="reel-cover">
              <Image
                data-event-art
                unoptimized
                alt=""
                width={640}
                height={410}
                src={eventArtwork(event)}
              />
              <b>{categoryLabel(event.category, locale)}</b>
              <small>{t("Ảnh minh họa", "Illustration")}</small>
            </div>
            <div className="reel-name">
              <strong>{event.title}</strong>
              <ArrowUpRight aria-hidden="true" />
            </div>
            <p>
              {[dateTime(event.startsAt, locale), event.city]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
