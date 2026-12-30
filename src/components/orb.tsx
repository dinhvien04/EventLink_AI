"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Pause, Play, Sparkles, Wallet } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import styles from "./orb.module.css";

const palette = ["#d1ff4d", "#ccbaff", "#87ebe0"];
type Particle = [number, number, number, number, number];

function sphere(count: number) {
  const points: Particle[] = [];
  for (let i = 1; i < count; i++) {
    const v = (Math.PI * i) / count;
    const radius = Math.sin(v);
    const length = Math.ceil(2.75 * count * radius);
    for (let j = 0; j < length; j++) {
      const a = (2 * Math.PI * j) / length;
      points.push([
        radius * Math.cos(a),
        Math.cos(v),
        radius * Math.sin(a),
        a * 3 + v * 4,
        v * 9 + a * 2,
      ]);
    }
  }
  return points;
}

// Projection and depth buckets avoid individual fill calls for thousands of dots.
function mountOrb(el: HTMLCanvasElement, area: HTMLElement) {
  const ctx = el.getContext("2d");
  if (!ctx) return;
  const { cos, sin, exp } = Math;
  const controller = new AbortController();
  const opts = { passive: true, signal: controller.signal };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const buckets: number[][] = Array.from({ length: 9 }, () => []);
  let points: Particle[] = [];
  let frame = 0,
    last = 0,
    t = 0,
    x = -0.1,
    y = 0.18;
  let targetX = 0,
    targetY = 0,
    pulse = 0,
    variant = 0;
  let visible = false;
  const draw = () => {
    const half = el.width / 2;
    if (!half) return;
    const radius = half * 0.68;
    const color = palette[variant];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.translate(half, half);
    const yaw = t * 0.32 + x * 0.95;
    const tilt = 0.38 + y * 0.82 + sin(t * 0.52) * 0.17;
    const cy = cos(yaw),
      sy = sin(yaw),
      ct = cos(tilt),
      st = sin(tilt);
    const glow = ctx.createRadialGradient(
      radius * 0.18,
      -radius * 0.15,
      0,
      0,
      0,
      radius * 1.35,
    );
    glow.addColorStop(0, color + "22");
    glow.addColorStop(0.71, color + "12");
    glow.addColorStop(1, color + "00");
    ctx.fillStyle = glow;
    ctx.fillRect(-half, -half, el.width, el.height);
    ctx.rotate(-0.48 + x * 0.24);
    for (const bucket of buckets) bucket.length = 0;
    for (const [a, b, d, phase, wave] of points) {
      const radial =
        1 +
        (0.066 + pulse * 0.103) * sin(phase + t) * cos(wave - t * 0.74) +
        0.05 * cos(5 * b - 2 * a + t) +
        pulse * 0.059;
      const u = (a * cy + d * sy) * radial,
        depth = (d * cy - a * sy) * radial;
      const v = b * radial * ct - depth * st,
        z = b * radial * st + depth * ct;
      const k = (radius * 3.7) / (3.7 - z);
      buckets[Math.max(0, Math.min(8, Math.floor((z + 1) * 4.5)))].push(
        k * u,
        k * v,
      );
    }
    ctx.fillStyle = color;
    for (let i = 0; i < buckets.length; i++) {
      const list = buckets[i],
        size = Math.max(0.85, radius * (0.004 + i * 0.00134));
      ctx.beginPath();
      ctx.globalAlpha = 0.085 + (i / 8) ** 1.55 * 0.9;
      for (let n = 0; n < list.length; n += 2)
        ctx.rect(list[n] - size / 2, list[n + 1] - size / 2, size, size);
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = half * 0.0034;
    for (let n = 0; n < 3; n++) {
      const a = n * 0.047 + y * 0.14,
        rx = radius * (1.25 + n * 0.032);
      const ry = radius * (0.275 + 0.065 * sin(t + n * 0.6) + 0.034 * n);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, a, 0, Math.PI * 2);
      ctx.globalAlpha = 0.24 + n * 0.068;
      ctx.stroke();
      const p = 0.5 + t * (0.65 + 0.055 * n) + n * 2.1;
      ctx.beginPath();
      ctx.arc(
        rx * cos(p) * cos(a) - ry * sin(p) * sin(a),
        rx * cos(p) * sin(a) + ry * sin(p) * cos(a),
        radius * 0.014,
        0,
        Math.PI * 2,
      );
      ctx.globalAlpha = 0.94;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const resize = () => {
    const side = Math.round(
      el.clientWidth * Math.min(1.6, devicePixelRatio || 1),
    );
    if (!side || (points.length && side === el.width && el.height === side))
      return;
    el.width = el.height = side;
    points = sphere(el.clientWidth > 270 ? 46 : 30);
    draw();
  };
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    if (dt >= 0.03) {
      last = now;
      t += dt;
      x += (targetX - x) * (1 - exp(-dt * 6));
      y += (targetY - y) * (1 - exp(-dt * 6));
      pulse *= exp(-dt * 2.5);
      draw();
    }
    frame = requestAnimationFrame(tick);
  };
  const resume = () => {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden || controller.signal.aborted) return;
    resize();
    if (reduced.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  area.addEventListener(
    "pointermove",
    (e) => {
      if (reduced.matches || e.pointerType === "touch") return;
      const box = area.getBoundingClientRect();
      targetX = (2 * (e.clientX - box.left)) / box.width - 1;
      targetY = (2 * (e.clientY - box.top)) / box.height - 1;
    },
    opts,
  );
  area.addEventListener(
    "pointerleave",
    () => {
      targetX = targetY = 0;
    },
    opts,
  );
  const respond = (e: globalThis.Event) => {
    if (reduced.matches || !(e.target instanceof Element)) return;
    const next = Number(e.target.closest("a")?.dataset.color || 0);
    if (next !== variant || e.target === el) pulse = 1;
    variant = next;
  };
  area.addEventListener("pointerover", respond, opts);
  area.addEventListener("focusin", respond, opts);
  reduced.addEventListener("change", resume, opts);
  document.addEventListener("visibilitychange", resume, opts);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  });
  observer.observe(el);
  const dimensions = new ResizeObserver(() => {
    if (visible) resize();
  });
  dimensions.observe(el);
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
    observer.disconnect();
    dimensions.disconnect();
  };
}

export function AssistantSpot() {
  const { t, lowData } = useI18n();
  const area = useRef<HTMLElement>(null);
  const orb = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!lowData && !paused && orb.current && area.current) {
      return mountOrb(orb.current, area.current);
    }
  }, [lowData, paused]);

  return (
    <section
      className={styles.area}
      aria-labelledby="assistant-spot"
      ref={area}
    >
      {!lowData && (
        <div className={styles.globe}>
          <canvas className={styles.canvas} ref={orb} aria-hidden="true" />
          <button
            className={styles.motion}
            type="button"
            aria-label={
              paused
                ? t("Bật chuyển động quả cầu", "Play sphere animation")
                : t("Tạm dừng chuyển động quả cầu", "Pause sphere animation")
            }
            onClick={() => setPaused(!paused)}
          >
            {paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      )}
      <div className={styles.copy}>
        <div className={styles.brand}>
          <Sparkles size={24} aria-hidden="true" />
          EventLink AI
        </div>
        <h2 id="assistant-spot">{t("Bạn muốn đi đâu?", "Where to next?")}</h2>
        <p>
          {t(
            "Cho trợ lý biết bạn ở đâu, khi nào rảnh và muốn chi bao nhiêu để tìm sự kiện phù hợp.",
            "Tell the assistant your location, dates and budget to find events that fit your plans.",
          )}
        </p>
        <div className={styles.links}>
          <Link className={styles.ask} href="/assistant" prefetch={false}>
            <Sparkles size={18} aria-hidden="true" />
            {t("Gợi ý cho tôi", "Find my event")}
          </Link>
          <Link href="/planner" data-color="1" prefetch={false}>
            <Wallet size={18} aria-hidden="true" />
            {t("Dự toán chi phí", "Plan costs")}
          </Link>
          <Link href="/watchlist" data-color="2" prefetch={false}>
            <Bookmark size={18} aria-hidden="true" />
            {t("Đang theo dõi", "Saved events")}
          </Link>
        </div>
      </div>
    </section>
  );
}
