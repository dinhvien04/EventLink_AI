"use client";
import { EventRoutes } from "./event-options";
import Link from "next/link";
import { useState } from "react";
import type { Event } from "@/contracts/eventlink";
import type { Conversation } from "@/lib/concierge";
import {
  requestFor,
  shortlist,
  buildItinerary,
  distanceKm,
  estimateBudget,
} from "@/lib/concierge-actions";
import { prepareDraft } from "@/lib/trip-draft";
import { money, parseAmount, dateTime } from "@/lib/format";
import { categoryLabel } from "@/lib/event-labels";
import { useI18n } from "@/i18n/locale";
import { TicketBadge, OfferPrice } from "./common";
import styles from "./concierge.module.css";

export function ConciergePanel({
  turn,
  events,
  reports,
  now,
}: {
  turn: Conversation;
  events: Event[];
  reports?: ReadonlyMap<string, string>;
  now: number;
}) {
  const { locale, t } = useI18n();
  const [travel, setTravel] = useState("");
  const [food, setFood] = useState("");
  const [buffer, setBuffer] = useState("30");
  const picks = shortlist(events, turn, now, reports);
  const plan = turn.intent === "plan",
    compare = turn.intent === "compare";
  const { prefs } = requestFor(turn);
  const estimates = [parseAmount(travel), parseAmount(food)] as const;
  const extras =
    estimates[0] === null || estimates[1] === null
      ? null
      : (estimates[0] + estimates[1]) * turn.people;
  const cap =
    turn.maxBudget === undefined ? undefined : turn.maxBudget - (extras ?? 0);
  const { chosen, skipped } = plan
    ? buildItinerary(
        picks,
        Number(buffer),
        cap,
        turn.people,
        !!turn.dateFrom &&
          !!turn.dateTo &&
          Date.parse(turn.dateTo) - Date.parse(turn.dateFrom) === 86400000,
      )
    : { chosen: picks, skipped: [] };
  const costs = estimateBudget(chosen, turn.people, ...estimates);
  const total = (v: number | null) => money(v, "VND", locale);
  const reason = {
    date: t("Khác ngày", "Different day"),
    overlap: t("Trùng giờ", "Overlapping dates"),
    unknown: t("Thiếu giờ kết thúc", "End time unknown"),
    city: t("Khác hoặc thiếu thành phố", "Different or missing city"),
    buffer: t("Thiếu thời gian di chuyển", "Transfer too short"),
    budget: t("Quá hạn mức hoặc thiếu giá", "Over budget or unpriced"),
  };
  const first = chosen[0]?.event;
  if (!picks.length || (compare && picks.length < 2))
    return (
      <p>
        {t(
          "Không còn đủ lịch phù hợp. Hãy tìm lại.",
          "Not enough current dates. Please search again.",
        )}
      </p>
    );
  return (
    <div className={styles.board}>
      {plan && (
        <fieldset className={styles.options}>
          <legend>
            {t(
              "Ước tính mỗi người cho cả chuyến",
              "Estimates per person for this trip",
            )}{" "}
            · {turn.people} {t("người", "people")}
          </legend>
          <label>
            {t("Dự phòng di chuyển", "Transfer buffer")}
            <select value={buffer} onChange={(e) => setBuffer(e.target.value)}>
              {[15, 30, 45, 60, 90, 120].map((n) => (
                <option key={n} value={n}>
                  {n} {t("phút", "min")}
                </option>
              ))}
            </select>
          </label>
          {[
            { value: travel, set: setTravel, label: t("Đi lại", "Transport") },
            { value: food, set: setFood, label: t("Ăn uống", "Meals") },
          ].map(({ value, set, label }) => (
            <label key={label}>
              {label} (VND)
              <input
                type="number"
                min={0}
                max={1e9}
                value={value}
                placeholder={t("Chưa rõ", "Unknown")}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          ))}
        </fieldset>
      )}
      <div className={styles.cards}>
        {chosen.map(
          ({ event: e, offer, source, accessSource, priceSource }, i) => {
            const dist = first && i ? distanceKm(first, e, now) : null;
            return (
              <article key={e.id}>
                <small>
                  {String(i + 1).padStart(2, "0")} /{" "}
                  {categoryLabel(e.category, locale)}
                </small>
                <h3>
                  <Link href={"/events/" + encodeURIComponent(e.id)}>
                    {e.title}
                  </Link>
                </h3>
                <p>{dateTime(e.startsAt, locale)} · UTC+7</p>
                <p>
                  {[e.venue, e.city].filter(Boolean).join(", ") ||
                    t("Chưa rõ địa điểm", "Venue unknown")}
                </p>
                {compare && i > 0 && (
                  <p>
                    {t("Từ điểm đầu", "From first venue")} ·{" "}
                    {dist === null
                      ? t("Thiếu tọa độ", "Coordinates missing")
                      : dist.toFixed(1) +
                        " km " +
                        t("đường thẳng", "straight line")}
                  </p>
                )}
                <strong>
                  {offer ? (
                    <OfferPrice offer={offer} />
                  ) : (
                    t("Chưa xác minh giá", "Price unverified")
                  )}
                </strong>
                {e.officialUrl === null ? (
                  <small>
                    {t(
                      "Lịch từ báo chí · chưa xác nhận vé",
                      "Reported schedule · tickets unconfirmed",
                    )}
                  </small>
                ) : (
                  <TicketBadge status={offer?.status ?? "UNKNOWN"} />
                )}
                {(compare || prefs.access !== "any") && (
                  <p>
                    {t("Tiếp cận", "Access")} ·{" "}
                    {accessSource && e.accessibility.status === "verified"
                      ? e.accessibility.details
                      : t("Chưa xác minh", "Unverified")}
                  </p>
                )}
                <p>
                  {t("Phù hợp", "Matches")} ·{" "}
                  {[
                    e.city,
                    categoryLabel(e.category, locale),
                    turn.freeOnly && t("miễn phí", "free"),
                    turn.maxBudget !== undefined &&
                      t("vé trong hạn mức", "ticket within budget"),
                    turn.wheelchair &&
                      t("có thông tin xe lăn", "wheelchair information"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className={styles.links}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("Nguồn lịch", "Schedule source")} ↗
                  </a>
                  {priceSource && (
                    <a
                      href={priceSource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("Nguồn giá", "Price source")} ↗
                    </a>
                  )}
                  {accessSource && (
                    <a
                      href={accessSource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("Nguồn tiếp cận", "Access source")} ↗
                    </a>
                  )}
                </div>
                <EventRoutes event={e} />
              </article>
            );
          },
        )}
      </div>
      {plan && (
        <>
          {skipped.map(({ pick, reason: r }) => (
            <p key={pick.event.id}>
              {reason[r]} · {pick.event.title}
            </p>
          ))}
          <div className={styles.totals} aria-live="polite">
            <span>
              {t(
                "Tổng vé theo giá cao nhất của hạng đã chọn",
                "Tickets at the upper end of the selected tier",
              )}
              : {total(costs.tickets)}
            </span>
            <span>
              {t("Chi phí tự ước tính", "Your estimates")}:{" "}
              {total(costs.extras)}
            </span>
            <strong>
              {t("Tổng nhóm", "Group total")} · {total(costs.total)}
            </strong>
            {turn.maxBudget !== undefined && (
              <span>
                {t("Ngân sách", "Budget")} · {total(turn.maxBudget)}{" "}
                {costs.total === null
                  ? t("· Chưa đủ dữ liệu", "· Incomplete")
                  : costs.total <= turn.maxBudget
                    ? t("· Trong hạn mức", "· Within budget")
                    : t("· Vượt hạn mức", "· Over budget")}
              </span>
            )}
          </div>
          <p>
            {t(
              "Thời gian dự phòng do bạn chọn. Điền cả hai khoản, kể cả khi bằng 0. Không xác nhận còn vé.",
              "You set the transfer buffer. Enter both estimates, even when zero. Ticket availability is not guaranteed.",
            )}
          </p>
          {first && (
            <Link
              className="button secondary"
              href={
                "/planner?eventId=" +
                encodeURIComponent(first.id) +
                "&draft=concierge"
              }
              onNavigate={() =>
                prepareDraft({
                  eventId: first.id,
                  budget: turn.maxBudget,
                  tickets: costs.tickets,
                  travel:
                    estimates[0] === null ? null : estimates[0] * turn.people,
                  food:
                    estimates[1] === null ? null : estimates[1] * turn.people,
                })
              }
            >
              {t(
                "Chuyển dự toán nhóm sang Ngân sách",
                "Review group costs in Budget Planner",
              )}
            </Link>
          )}
        </>
      )}
    </div>
  );
}
