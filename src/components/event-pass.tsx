"use client";

import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Copy,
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
  viewOnly?: boolean;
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
  const [open, setOpen] = useState(false);
  const back = Math.abs(turn) % 2 === 1;
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const ticket = useRef<HTMLButtonElement>(null);
  const frame = useRef<number | null>(null);
  const suppressClick = useRef(false);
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
  function resetPose() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    start.current = null;
    const el = ticket.current;
    if (!el) return;
    delete el.dataset.dragging;
    for (const key of ["--tilt", "--pitch", "--drag", "--shine"])
      el.style.removeProperty(key);
  }
  useEffect(() => {
    if (still) resetPose();
    return resetPose;
  }, [still]);

  function move(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary) return;
    const el = e.currentTarget;
    const { clientX, clientY, pointerType } = e;
    const origin = start.current;
    if (origin) {
      if (e.pointerId !== origin.id) return;
      if (Math.hypot(clientX - origin.x, clientY - origin.y) > 6)
        suppressClick.current = true;
      if (!suppressClick.current) return;
    } else if (pointerType !== "mouse") return;
    if (still || !dialog.current?.open) return;

    // Keep hover tilt separate from the flip, coalescing high-rate pointer moves.
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      if (origin) {
        const drag = Math.max(-1, Math.min(1, (clientX - origin.x) / box.width));
        el.dataset.dragging = "true";
        el.style.setProperty("--drag", drag * 180 + "deg");
      } else {
        const x = (clientX - box.left) / box.width - 0.5;
        const y = (clientY - box.top) / box.height - 0.5;
        el.style.setProperty("--tilt", x * 26 + "deg");
        el.style.setProperty("--pitch", -y * 18 + "deg");
        el.style.setProperty("--shine", 48 + x * 74 + "%");
      }
    });
  }
  function end(e: PointerEvent<HTMLButtonElement>) {
    const origin = start.current;
    if (!origin || e.pointerId !== origin.id) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) > 6) suppressClick.current = true;
    if (e.type === "pointerup") {
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > e.currentTarget.offsetWidth * 0.19) {
        setTurn((n) => n + Math.sign(dx));
      } else if (e.pointerType === "touch" && !suppressClick.current) {
        // A tap during a swipe transition may not generate a compatibility click.
        // Handle the completed touch once, keeping native keyboard activation.
        suppressClick.current = true;
        setTurn((n) => n + 1);
      }
    }
    resetPose();
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {setOpen(true); dialog.current?.showModal();}}
        aria-haspopup="dialog"
      >
        <Ticket size={19} aria-hidden="true" />
        {t("Xem vé 3D", "3D ticket")}
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="pass-title"
        onClose={() => { resetPose(); setTurn(0); setOpen(false); }}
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
            ref={ticket}
            className={styles.ticket}
            data-still={still}
            aria-describedby="pass-notice"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              resetPose();
              start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
              suppressClick.current = false;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onPointerLeave={() => {
              if (start.current === null) resetPose();
            }}
            onClick={(e) => {
              if (!e.detail || !suppressClick.current) setTurn((n) => n + 1);
              suppressClick.current = false;
            }}
          >
            <span className={styles.lean}>
              <span
                className={styles.inner}
                style={{
                  transform: `rotateY(calc(${turn * 180}deg + var(--drag, 0deg)))`,
                }}
              >
                <span className="sr-only">{flip}</span>
                <span className={styles.front} aria-hidden={back}>
                  <span className={styles.art}>
                    {open && !lowData && (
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
  async function share(copyOnly = false) {
    setCopied(false);
    setFallback("");
    const url = window.location.origin + window.location.pathname;
    try {
      if (!copyOnly && navigator.share) {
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
      {!props.viewOnly && <PassCard {...props} />}
      <button
        type="button"
        aria-label={t("Chia sẻ sự kiện", "Share event")}
        onClick={() => void share()}
      >
        <Share2 size={17} />
      </button>
      <button type="button" aria-label={t("Sao chép liên kết", "Copy link")}
        title={t("Sao chép liên kết", "Copy link")} onClick={() => void share(true)}>
        <Copy size={17} />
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
