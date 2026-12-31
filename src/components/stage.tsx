"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  CalendarDays,
  Film,
  Footprints,
  Music2,
  PartyPopper,
  Pause,
  Play,
} from "lucide-react";
import { useI18n } from "@/i18n/locale";
import styles from "./stage.module.css";

const scenes = [
  {
    Icon: AudioLines,
    label: ["Âm nhạc trực tiếp", "Live music"],
    headline: ["Đêm nhạc", "The night"],
    flourish: ["đang gọi.", "is calling."],
    intro: [
      "Khám phá concert, lễ hội và những trải nghiệm gần bạn.",
      "Find concerts, festivals and experiences near you.",
    ],
    colors: ["#7befff", "#f691ec", "#fff2b8", "#fe558b"],
  },
  {
    Icon: PartyPopper,
    label: ["Lễ hội", "Festivals"],
    headline: ["Sắc màu", "Spring in"],
    flourish: ["hội xuân.", "full bloom."],
    intro: [
      "Đón mùa lễ hội cùng tiếng trống và những điệu múa lân.",
      "Follow the drums and the colors of the lion dance.",
    ],
    colors: ["#ffc749", "#ec573f", "#ffe695", "#e25122"],
  },
  {
    Icon: Footprints,
    label: ["Thể thao", "Sports"],
    headline: ["Bứt phá", "Beyond"],
    flourish: ["giới hạn.", "the finish."],
    intro: [
      "Tìm cung đường cho lần lên vạch xuất phát tiếp theo.",
      "Choose the starting line for your next race.",
    ],
    colors: ["#def7ed", "#d9ffd0", "#cef9fd", "#ffffb6"],
  },
] as const;

const reducedQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(change: () => void) {
  const query = window.matchMedia(reducedQuery);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

const clamp = (n: number) => Math.max(0, Math.min(n, 1));

/** Decorative projected layers live outside React's render loop. */
function runStage(stage: HTMLElement, index: number): () => void {
  const camera = stage.querySelector<HTMLElement>("[data-camera]")!;
  const sun = stage.querySelector<HTMLElement>("[data-horizon]")!;
  const caption = stage.querySelector<HTMLElement>("[data-caption]")!;
  const canvas = stage.querySelector<HTMLCanvasElement>("canvas")!;
  const ctx = canvas.getContext("2d");
  const lean =
    navigator.hardwareConcurrency <= 4 ||
    matchMedia("(pointer: coarse)").matches;
  const particles = Array.from({ length: lean ? 36 : 134 }, () => ({
    x: Math.random() - 0.5,
    y: Math.random(),
    z: Math.random(),
    spin: Math.random() * Math.PI * 2,
  }));
  const colors = scenes[index].colors;
  const controls = new AbortController();
  const options = { signal: controls.signal, passive: true };
  let frame = 0,
    last = 0,
    time = 0,
    visible = false;
  let width = 0,
    height = 0,
    x = 0,
    y = 0,
    progress = 0;
  let pointerX = 0,
    pointerY = 0,
    depth = 0;

  function scroll() {
    depth = clamp(window.scrollY / (height * 0.84));
  }
  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight || 1;
    const scale = Math.min(lean ? 1 : 1.25, window.devicePixelRatio || 1);
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    ctx?.setTransform(scale, 0, 0, scale, 0, 0);
    scroll();
  }

  function paint() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (!index && width > 735) {
      // The fan of stage lights tracks the DJ as the camera moves forward.
      const ox = width * (0.738 - 0.155 * progress);
      const oy = height * (0.672 + 0.23 * progress);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 7; i++) {
        const side = i % 2 ? -1 : 1;
        ctx.save();
        ctx.translate(ox + side * (42 + 12 * i) * (1 + progress), oy);
        ctx.rotate(
          side * (0.28 + 0.19 * i + 0.075 * Math.cos(time * 0.68 + i)) +
            x * 0.18,
        );
        ctx.globalAlpha = 0.022 + progress * 0.11;
        ctx.fillStyle = i % 2 ? "#ef43ce" : "#44ddff";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-4 - i * 2, -width);
        ctx.lineTo(9 + i * 2, -width);
        ctx.fill();
        ctx.globalAlpha = 0.07 + 0.28 * progress;
        ctx.fillRect(0, -width, 1.3, width);
        ctx.restore();
      }
      ctx.restore();
    }
    const count =
      width < 640 ? Math.min(65, particles.length) : particles.length;
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const phase = p.spin + 1.3 * time,
        travel = (p.y + time * 0.043) % 1;
      const scale = 1 / Math.max(0.105, 0.44 + p.z * 1.72 - progress * 0.59);
      const px =
        width * (0.699 + (0.98 * p.x + 0.03 * Math.sin(phase)) * scale) -
        x * scale * 36;
      const py =
        height * (0.42 + (travel - 0.5) * 1.86 * scale) -
        y * scale * 17 -
        height * progress * 0.055 * scale;
      if (
        px < 0.26 * width ||
        px > width + 20 ||
        py < -14 ||
        py > height * 0.85
      )
        continue;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.spin + time * 1.97);
      ctx.globalAlpha =
        clamp((px / width - 0.26) * 3) *
        Math.sin(travel * Math.PI) *
        (0.44 + 0.38 * Math.cos(phase));
      ctx.fillStyle = colors[i % 4];
      const size = scale * (index === 2 ? 0.48 : 1 + progress * 0.55);
      ctx.fillRect(
        -scale,
        -1.7 * scale,
        size * 2.3 * Math.cos(p.spin + 2.6 * time),
        size * 3.4,
      );
      ctx.restore();
    }
  }

  function tick(now: number) {
    if (lean && now - last < 31) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    const easing = 1 - Math.exp(-dt * 9);
    x += (pointerX - x) * easing;
    y += (pointerY - y) * easing;
    progress += (depth - progress) * (1 - Math.exp(-dt * 22));

    // Inverse perspective maps scroll to the same apparent zoom at every width.
    const phone = width <= 735,
      fly = progress * (2 - progress);
    const zoom = 1.03 + fly * (index ? 0.43 : phone ? 0.57 : 1.04);
    const pan = (phone ? -0.12 : -0.16) * width * fly;
    const drift = x * Math.min(width / 1500, 1);
    camera.style.transform = `perspective(1250px) translate3d(${pan / zoom - drift * 15}px,${((phone ? 65 : 130) * progress) / zoom - y * 10}px,${1250 * (1 - 1 / zoom)}px) rotateY(${x * 2.9}deg) rotateX(${y * -2.5}deg)`;
    sun.style.transform = `translate3d(${drift * 15}px,${y * 10 - progress * 11}px,0) scale(${1 - progress * 0.08})`;
    caption.style.transform = `perspective(1080px) translate3d(${drift * 7 - width * progress * 0.23}px,${-height * progress * 0.19 + y * 4}px,${progress * 148}px) rotateY(${-progress * 17}deg)`;
    caption.style.opacity = String(1 - clamp((progress - 0.07) * 2));
    stage.style.setProperty("--dive", String(fly));
    paint();
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden || controls.signal.aborted) return;
    scroll();
    progress = depth;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  const size = new ResizeObserver(resize);
  resize();
  size.observe(stage);
  visibility.observe(stage);
  window.addEventListener("scroll", scroll, options);
  document.addEventListener("visibilitychange", update, options);
  stage.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse") return;
      const box = stage.getBoundingClientRect();
      pointerX = (event.clientX - box.left) / width - 0.5;
      pointerY = (event.clientY - box.top) / height - 0.5;
    },
    options,
  );
  stage.addEventListener(
    "pointerleave",
    () => {
      pointerX = pointerY = 0;
    },
    options,
  );

  return () => {
    controls.abort();
    visibility.disconnect();
    size.disconnect();
    cancelAnimationFrame(frame);
    for (const element of [camera, sun, caption])
      element.style.removeProperty("transform");
    caption.style.removeProperty("opacity");
    stage.style.removeProperty("--dive");
    ctx?.clearRect(0, 0, width, height);
  };
}

// The poster is the default. No video source is attached until a visitor opts in.
function StageFilm({ onFailure }: { onFailure: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [source] = useState(() =>
    matchMedia("(max-width: 767px)").matches
      ? "/media/cinematic/concert-loop-mobile.mp4"
      : "/media/cinematic/concert-loop.mp4",
  );
  useEffect(() => {
    const node = video.current!;
    let visible = false,
      revision = 0;
    const sync = () => {
      const turn = ++revision;
      if (!visible || document.hidden) node.pause();
      else
        void node.play().catch(() => {
          if (turn === revision) onFailure();
        });
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", sync);
    return () => {
      revision++;
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      node.pause();
    };
  }, [onFailure]);
  return (
    <video
      ref={video}
      className={styles.video}
      src={source}
      muted
      playsInline
      loop
      preload="none"
      aria-hidden="true"
      disablePictureInPicture
      onPlaying={(event) => {
        event.currentTarget.dataset.playing = "true";
      }}
      onError={onFailure}
    />
  );
}

export function Stage({ children }: { children: ReactNode }) {
  const { lowData, locale, t } = useI18n();
  const reduced = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(reducedQuery).matches,
    () => true,
  );
  const [film, setFilm] = useState<"off" | "on" | "failed">("off");
  const [paused, setPaused] = useState(false);
  const [index, setIndex] = useState(0);
  const failFilm = useCallback(() => setFilm("failed"), []);
  const stage = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const still = lowData || reduced || paused;
  const scene = scenes[index],
    lng = locale === "vi" ? 0 : 1;
  const [visited, setVisited] = useState([0]);
  const step = (delta: number) => {
    const next = (index + delta + scenes.length) % scenes.length;
    setVisited((old) => (old.includes(next) ? old : [...old, next]));
    setFilm("off");
    setIndex(next);
  };

  useEffect(() => {
    if (!stage.current || still) return;
    return runStage(stage.current, index);
  }, [index, still]);

  return (
    <section
      ref={stage}
      className={`discover-hero ${styles.stage} ${still ? styles.still : ""}`}
      aria-labelledby="stage-headline"
      aria-roledescription={t("Trình chiếu", "Carousel")}
      onTouchStart={(event) => {
        const finger = event.touches[0];
        touch.current =
          finger &&
          event.touches.length === 1 &&
          !(event.target as Element).closest("form,button,a")
            ? { x: finger.clientX, y: finger.clientY }
            : null;
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
      onTouchEnd={(event) => {
        const start = touch.current,
          end = event.changedTouches[0];
        touch.current = null;
        if (!start || !end || event.touches.length) return;
        const dx = end.clientX - start.x,
          dy = end.clientY - start.y;
        if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.85)
          step(dx < 0 ? 1 : -1);
      }}
    >
      {!lowData && (
        <div className={styles.lens} aria-hidden="true">
          <div className={styles.camera} data-camera="">
            {visited.map((i) => (
              <div
                key={i}
                className={
                  i === 0 ? styles.film : i === 1 ? styles.festival : styles.run
                }
                data-scene={i === index ? "active" : "idle"}
              >
                {i === 0 && <div className={styles.horizon} data-horizon="" />}
              </div>
            ))}
            {!still && film === "on" && index === 0 && (
              <StageFilm onFailure={failFilm} />
            )}
          </div>
        </div>
      )}
      {!still && <canvas className={styles.air} aria-hidden="true" />}
      {!still && index === 0 && (
        <button
          type="button"
          className={styles.filmSwitch}
          aria-pressed={film === "on"}
          onClick={() => setFilm(film === "on" ? "off" : "on")}
        >
          <Film size={16} aria-hidden="true" />
          {film === "failed"
            ? t("Thử lại video", "Retry video")
            : film === "on"
              ? t("Tắt video", "Stop video")
              : t("Bật video", "Play video")}
        </button>
      )}
      <div className={styles.lead}>
        <div
          aria-live="polite"
          aria-atomic="true"
          className={styles.caption}
          data-caption=""
        >
          <div className={styles.label}>
            <scene.Icon aria-hidden="true" />
            {scene.label[lng]}
          </div>
          <h1 className={styles.title} id="stage-headline" key={index}>
            <span>{scene.headline[lng]}</span> <em>{scene.flourish[lng]}</em>
          </h1>
          <p>{scene.intro[lng]}</p>
        </div>
        <div className={styles.search}>{children}</div>
      </div>
      <div className={styles.base}>
        <div className={styles.controls}>
          <div className={styles.index} aria-hidden="true">
            <b>0{index + 1}</b>
            <span>
              <i style={{ transform: `translateX(${index * 100}%)` }} />
            </span>
            03
          </div>
          {!lowData && !reduced && (
            <button
              type="button"
              className={styles.motion}
              onClick={() => setPaused(!paused)}
              aria-label={
                paused
                  ? t("Bật hiệu ứng", "Play effects")
                  : t("Tạm dừng hiệu ứng", "Pause effects")
              }
            >
              {paused ? (
                <Play aria-hidden="true" />
              ) : (
                <Pause aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            aria-label={t("Cảnh trước", "Previous scene")}
            onClick={() => step(-1)}
          >
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t("Cảnh sau", "Next scene")}
            onClick={() => step(1)}
          >
            <ArrowRight size={19} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.dive} aria-hidden="true">
          <i />
          {t("Cuộn để khám phá", "Scroll to explore")}
        </div>
        <div className={styles.links}>
          <a href="#catalog">
            <CalendarDays size={17} aria-hidden="true" />
            {t("Xem lịch", "Calendar")}
          </a>
          <Link href="/concerts" prefetch={false}>
            <Music2 size={17} aria-hidden="true" />
            Concert Hub
          </Link>
        </div>
      </div>
    </section>
  );
}
