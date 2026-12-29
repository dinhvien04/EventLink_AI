"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/locale";
import styles from "./cinematic-concert-hero.module.css";

const mediaRoot = "/media/cinematic";
const reducedQuery = "(prefers-reduced-motion: reduce)";
const mobileQuery = "(max-width: 767px)";

function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function usePageVisible() {
  return useSyncExternalStore(
    (notify) => {
      document.addEventListener("visibilitychange", notify);
      return () => document.removeEventListener("visibilitychange", notify);
    },
    () => document.visibilityState === "visible",
    () => true,
  );
}

const credits = [
  { name: "Zachary ZHANG", href: "https://www.pexels.com/video/vibrant-pink-laser-light-show-at-night-event-30260817/" },
  { name: "Mike Carter", href: "https://www.pexels.com/video/fireworks-on-festival-13260866/" },
  { name: "Ike Unger", href: "https://www.pexels.com/video/aerial-night-view-of-large-outdoor-concert-crowd-38892284/" },
];

export function CinematicConcertHero() {
  const { t, lowData } = useI18n();
  const reduced = useMediaQuery(reducedQuery);
  const mobile = useMediaQuery(mobileQuery);
  const visible = usePageVisible();
  const hero = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [inView, setInView] = useState(false);
  const [entered, setEntered] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const node = hero.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting);
      if (entry.isIntersecting) setEntered(true);
    }, { threshold: 0.1 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const eligible = !lowData && !reduced;
  const load = eligible && entered && !failed;
  const source = mobile ? `${mediaRoot}/concert-loop-mobile.mp4` : `${mediaRoot}/concert-loop.mp4`;
  const playing = load && visible && inView && !paused && !blocked;

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!playing) {
      el.pause();
      return;
    }
    let cancelled = false;
    el.muted = true;
    void el.play().catch((error: unknown) => {
      if (cancelled) return;
      // AbortError is normal when playback is interrupted by a preference change.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setBlocked(true);
    });
    return () => {
      cancelled = true;
      el.pause();
    };
  }, [playing, source, attempt]);

  // A source change resets the decoded-frame state via the media event; static
  // mode never mounts a video or fetches its bytes.
  const status = reduced
    ? t("Ảnh tĩnh · Giảm chuyển động", "Still image · Reduced motion")
    : lowData
      ? t("Ảnh tĩnh · Tiết kiệm dữ liệu", "Still image · Data saver")
      : failed
        ? t("Không tải được video · Đang hiển thị ảnh tĩnh", "Video unavailable · Showing still image")
        : blocked
          ? t("Tự động phát bị chặn · Nhấn nút phát", "Autoplay blocked · Press play")
          : paused
            ? t("Video đã tạm dừng", "Video paused")
            : !ready
              ? t("Đang tải video", "Loading video")
              : t("Video không âm thanh", "Silent video");

  function toggle() {
    if (failed) {
      setFailed(false);
      setBlocked(false);
      setReady(false);
      setPaused(false);
      setAttempt((n) => n + 1);
    } else if (paused || blocked) {
      setPaused(false);
      setBlocked(false);
      // User activation matters when the browser has blocked autoplay.
      const el = video.current;
      if (el && visible && inView) {
        void el.play().catch(() => setBlocked(true));
      }
    } else {
      setPaused(true);
      video.current?.pause();
    }
  }

  return (
    <div className={styles.preview}>
      <Link className={styles.back} href="/concerts" prefetch={false}>
        <ArrowLeft size={17} aria-hidden="true" />
        {t("Quay lại Concert Hub", "Back to Concert Hub")}
      </Link>
      <section className={styles.hero} ref={hero} aria-labelledby="cinematic-title" data-testid="cinematic-hero">
        <div className={styles.media} aria-hidden="true">
          {load && (
            <video
              key={`${source}-${attempt}`}
              ref={video}
              className={styles.video}
              data-ready={ready}
              data-testid="cinematic-video"
              src={source}
              muted
              loop
              playsInline
              preload="none"
              disablePictureInPicture
              tabIndex={-1}
              onLoadStart={() => setReady(false)}
              onLoadedData={() => setReady(true)}
              onError={() => { setReady(false); setFailed(true); }}
            />
          )}
        </div>
        <div className={styles.shade} aria-hidden="true" />
        <div className={styles.content}>
          <div className={styles.eyebrow}><span /> EVENTLINK AI / CONCERTS</div>
          <h1 id="cinematic-title">
            {t("Đêm nhạc", "The night")}<br />
            <span>{t("đang gọi.", "is calling.")}</span>
          </h1>
          <p>{t("Tìm concert tiếp theo, theo dõi lịch diễn và kiểm tra thông tin vé trước khi lên đường.", "Find your next concert, follow the tour dates, and check ticket information before you go.")}</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/concerts" prefetch={false}>
              {t("Khám phá concert", "Explore concerts")} <ArrowRight size={20} aria-hidden="true" />
            </Link>
            <Link className={styles.secondary} href="/concerts/calendar" prefetch={false}>
              <CalendarDays size={19} aria-hidden="true" /> {t("Xem lịch diễn", "View calendar")}
            </Link>
          </div>
        </div>
        <div className={styles.controls}>
          <span className={styles.status} role="status">{status}</span>
          {eligible && (
            <button type="button" onClick={toggle} className={styles.transport}
              aria-label={failed ? t("Thử tải lại video", "Retry video") : paused || blocked ? t("Phát video", "Play video") : t("Tạm dừng video", "Pause video")}>
              {failed ? <RotateCcw size={20} aria-hidden="true" /> : paused || blocked ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}
            </button>
          )}
        </div>
      </section>
      <div className={styles.footnote}>
        <p>{t("Hình ảnh minh họa không đại diện cho sự kiện đang mở bán.", "Illustrative footage, not a listing of events currently on sale.")}</p>
        <div className={styles.credits}>
          <span>{t("Video:", "Footage:")}</span>
          {credits.map((credit) => <a key={credit.href} href={credit.href} target="_blank" rel="noreferrer">{credit.name}</a>)}
          <a href="https://www.pexels.com/license/" target="_blank" rel="noreferrer">Pexels License</a>
        </div>
      </div>
    </div>
  );
}
