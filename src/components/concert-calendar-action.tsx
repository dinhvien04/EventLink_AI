"use client";
import { CalendarPlus } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { calendarTime, concertCalendar } from "@/lib/concert-calendar";
import type { ConcertItem } from "@/lib/concerts";
import { dateTime } from "@/lib/format";

export function ConcertCalendarAction({
  item,
  kind,
  now,
}: {
  item: ConcertItem;
  kind: "performance" | "sale";
  now: number;
}) {
  const { t, locale } = useI18n();
  const at = calendarTime(item, kind, now);
  if (!at) return null;
  const sale = kind === "sale";
  const label = sale
    ? t("Tải lịch mở bán (.ics)", "Download sale reminder (.ics)")
    : item.event.category === "concert"
      ? t("Tải lịch diễn (.ics)", "Download performance (.ics)")
      : t("Tải lịch sự kiện (.ics)", "Download event (.ics)");
  function download() {
    const file = concertCalendar(item, kind, locale, new Date());
    if (!file) return;
    const href = URL.createObjectURL(
      new Blob([file.text], { type: "text/calendar;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Let the browser initiate its local download before releasing the object.
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  return (
    <div className="concert-calendar-action">
      <button
        type="button"
        className="button secondary small"
        aria-label={label + ": " + item.event.title}
        onClick={download}
      >
        <CalendarPlus size={16} aria-hidden="true" /> {label}
      </button>
      <small>
        {dateTime(at, locale)} · {t("Giờ Việt Nam", "Vietnam time")}
      </small>
      {sale && (
        <small>
          {t(
            "Nhắc mốc mở bán, không xác nhận còn vé.",
            "Sale reminder, not confirmation of stock.",
          )}
        </small>
      )}
    </div>
  );
}
