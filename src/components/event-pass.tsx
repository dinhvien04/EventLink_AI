"use client";

import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Pause,
  Play,
  Rotate3D,
  Share2,
  Ticket,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { Event, TicketOffer } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { dateTime } from "@/lib/format";
import { categoryLabel } from "@/lib/event-labels";
import { eventArtwork } from "@/lib/event-artwork";
import { OfferPrice } from "./common";
import styles from "./event-pass.module.css";

function observeMotion(update: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function useStill() {
  const { lowData } = useI18n();
  const reduced = useSyncExternalStore(observeMotion, reduceMotion, () => true);
  return lowData || reduced;
}

function Countdown({ startsAt }: { startsAt: string }) {
  const { t } = useI18n();
  const still = useStill();
  const [choice, setChoice] = useState<boolean | null>(null);
  const paused = choice ?? still;
  // Mounted after receiving the event. No server clock is used to validate offers.
  const [now, setNow] = useState(() => Date.now());
  const remaining = Math.ceil((Date.parse(startsAt) - now) / 1000);
  const ended = remaining <= 0;
  useEffect(() => {
    if (paused || ended) return;
    let timer: number | undefined;
    function resync() {
      window.clearInterval(timer);
      if (document.hidden) return;
      setNow(Date.now());
      timer = window.setInterval(() => setNow(Date.now()), 1000);
    }
    resync();
    document.addEventListener("visibilitychange", resync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [paused, ended]);
  if (ended)
    return <small>{t("Đã qua giờ bắt đầu", "Start time has passed")}</small>;
  const labels = [
    t("ngày", "days"),
    t("giờ", "hours"),
    t("phút", "min"),
    t("giây", "sec"),
  ];
  const numbers = [
    Math.floor(remaining / 86400),
    Math.floor(remaining / 3600) % 24,
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ];
  return (
    <div className={styles.timer}>
      <div
        role="timer"
        aria-label={t("Đếm ngược", "Countdown")}
        className={styles.digits}
      >
        {numbers.map((n, i) => (
          <span key={labels[i]}>
            <b>{String(n).padStart(2, "0")}</b>
            <small>{labels[i]}</small>
          </span>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setChoice(!paused)}
        aria-label={
          paused
            ? t("Chạy đếm ngược", "Start countdown")
            : t("Tạm dừng đếm ngược", "Pause countdown")
        }
      >
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
    </div>
  );
}

type PassProps = {
  event: Event;
  /** Only pass offers that are current, validated and safe for display. */
  offer?: TicketOffer;
};

function PassPrice({ offer }: Pick<PassProps, "offer">) {
  const { t } = useI18n();
  return offer && offer.priceMin !== null && offer.currency ? (
    <OfferPrice offer={offer} />
  ) : (
    t("Giá chưa xác nhận", "Price unconfirmed")
  );
}

export function TicketStub({ event, offer }: PassProps) {
  const { locale, t } = useI18n();
  const start = event.startsAt;
  const dated = start && Number.isFinite(Date.parse(start));
  return (
    <div className={styles.stub}>
      <div>
        <strong>{dateTime(start, locale)}</strong>
        <small>{t("Giờ Việt Nam", "Vietnam time")} (UTC+7)</small>
      </div>
      {dated && <Countdown startsAt={start} key={start} />}
      <div className={styles.fare}>
        <div>
          <small>
            {offer?.category || t("Giá tham khảo", "Reference price")}
          </small>
          <strong>
            <PassPrice offer={offer} />
          </strong>
        </div>
        <span className={styles.barcode} aria-hidden="true" />
      </div>
    </div>
  );
}

function PassCard({ event, offer }: PassProps) {
  const { t, locale, lowData } = useI18n();
  const still = useStill();
  const [turn, setTurn] = useState(0);
  const back = Math.abs(turn) % 2 === 1;
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const place =
    [event.venue, event.city].filter(Boolean).join(", ") ||
    t("Địa điểm chưa rõ", "Venue unknown");
  const time = dateTime(event.startsAt, locale);
  const mark = (
    <span className={styles.mark}>
      <AudioLines aria-hidden="true" />
      EventLink AI
    </span>
  );
  const label = t(
    "Vé minh họa · Không dùng để vào cửa",
    "Sample ticket · Not valid for entry",
  );
  const flip = back
    ? t("Xem mặt trước", "Show front")
    : t("Lật mặt sau", "Show back");
  function tilt(element: HTMLButtonElement, x: number, y: number) {
    element.style.setProperty("--tilt", x + "deg");
    element.style.setProperty("--pitch", y + "deg");
    element.style.setProperty("--shine", 42 + x * 1.3 + "%");
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary) return;
    const el = e.currentTarget;
    if (start.current !== null) {
      const delta = e.clientX - start.current;
      if (Math.abs(delta) > 5) dragged.current = true;
      if (!still)
        tilt(
          el,
          Math.max(-180, Math.min(180, (200 * delta) / el.offsetWidth)),
          0,
        );
    } else if (e.pointerType === "mouse" && !still) {
      const box = el.getBoundingClientRect();
      tilt(
        el,
        ((e.clientX - box.left - box.width / 2) * 28) / box.width,
        ((box.top + box.height / 2 - e.clientY) * 20) / box.height,
      );
    }
  }
  function end(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary) return;
    const el = e.currentTarget;
    if (start.current !== null && e.type === "pointerup") {
      const fraction = (e.clientX - start.current) / el.offsetWidth;
      if (Math.abs(fraction) > 0.19) {
        dragged.current = true;
        setTurn((n) => n + Math.sign(fraction));
      }
    }
    start.current = null;
    delete el.dataset.dragging;
    tilt(el, 0, 0);
  }
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
      >
        <Ticket size={19} aria-hidden="true" />
        {t("Xem vé 3D", "3D ticket")}
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="pass-title"
        onClose={() => setTurn(0)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            setTurn((n) => n + (e.key === "ArrowRight" ? 1 : -1));
          }
        }}
      >
        <div className={styles.row}>
          <h2 id="pass-title">{t("Vé sự kiện 3D", "3D event ticket")}</h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label={t("Đóng", "Close")}
          >
            <X size={18} />
          </button>
        </div>
        <div className={styles.space}>
          <button
            type="button"
            className={styles.ticket}
            aria-describedby="pass-notice"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              start.current = e.clientX;
              dragged.current = false;
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.dataset.dragging = "true";
            }}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onPointerLeave={(e) => {
              if (start.current === null) end(e);
            }}
            onClick={(e) => {
              if (!e.detail || !dragged.current) setTurn((n) => n + 1);
              dragged.current = false;
            }}
          >
            <span
              className={styles.inner}
              style={{
                transform:
                  "rotateX(var(--pitch,0deg)) rotateY(calc(" +
                  turn * 180 +
                  "deg + var(--tilt,0deg)))",
              }}
            >
              <span className="sr-only">{flip}</span>
              <span className={styles.front} aria-hidden={back}>
                <span className={styles.art}>
                  {!lowData && (
                    <Image
                      fill
                      unoptimized
                      src={eventArtwork(event)}
                      draggable={false}
                      alt=""
                    />
                  )}
                  <span className={styles.row}>
                    {mark}
                    <span>{categoryLabel(event.category, locale)}</span>
                  </span>
                  <span className={styles.stamp}>
                    <AudioLines aria-hidden="true" />
                  </span>
                  <strong>{event.title}</strong>
                </span>
                <span className={styles.where}>
                  <b>{time}</b>
                  <span>{place}</span>
                </span>
                <span className={styles.bottom}>
                  <span className={styles.barcode} aria-hidden="true" />
                  <b>DEMO</b>
                </span>
              </span>
              <span className={styles.back} aria-hidden={!back}>
                <span className={styles.row}>
                  {mark}
                  <span>DEMO</span>
                </span>
                <strong>{time}</strong>
                <PassLine label={t("Sự kiện", "Event")}>{event.title}</PassLine>
                <PassLine label={t("Địa điểm", "Venue")}>{place}</PassLine>
                <PassLine
                  label={
                    offer?.category || t("Giá tham khảo", "Reference price")
                  }
                >
                  <PassPrice offer={offer} />
                </PassLine>
                <span className={styles.bottom}>
                  {t("Bản xem trước", "Preview")} <Ticket aria-hidden="true" />
                </span>
              </span>
            </span>
          </button>
        </div>
        <p id="pass-notice">{label}</p>
        <div className={styles.turns}>
          <button
            type="button"
            onClick={() => setTurn((n) => n - 1)}
            aria-label={t("Xoay trái", "Turn left")}
          >
            <ArrowLeft size={19} />
          </button>
          <button type="button" onClick={() => setTurn((n) => n + 1)}>
            <Rotate3D size={19} aria-hidden="true" />
            {flip}
          </button>
          <button
            type="button"
            onClick={() => setTurn((n) => n + 1)}
            aria-label={t("Xoay phải", "Turn right")}
          >
            <ArrowRight size={19} />
          </button>
        </div>
        <p>
          {t(
            "Kéo ngang để xoay hoặc chạm vào vé để lật.",
            "Drag sideways to rotate or tap to flip.",
          )}
        </p>
      </dialog>
    </>
  );
}

function PassLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className={styles.line}>
      <small>{label}</small>
      <b>{children}</b>
    </span>
  );
}

export function PassActions(props: PassProps) {
  const { t } = useI18n();
  const [fallback, setFallback] = useState("");
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) {
        await navigator.share({ title: props.event.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setFallback(url);
    }
  }
  return (
    <div className={styles.actions}>
      <PassCard {...props} />
      <button
        type="button"
        aria-label={t("Chia sẻ sự kiện", "Share event")}
        onClick={() => void share()}
      >
        <Share2 size={17} />
      </button>
      {copied && <small role="status">{t("Đã sao chép", "Copied")}</small>}
      {fallback && (
        <input
          readOnly
          aria-label={t("Liên kết sự kiện", "Event link")}
          value={fallback}
          onFocus={(e) => e.target.select()}
        />
      )}
    </div>
  );
}
