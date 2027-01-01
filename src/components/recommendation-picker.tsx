"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  MapPin,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { searchNotice } from "@/lib/assistant-search";
import { useI18n } from "@/i18n/locale";
import { categoryLabel } from "@/lib/event-labels";
import { workspaceIsActive } from "@/lib/api";
import {
  accessOptions,
  admissions,
  categories,
  defaults,
  readPreferences,
  storePreferences,
  times,
  type Preferences,
} from "@/lib/preferences";
import { recommend, selectPicks } from "@/lib/recommendations";
import { observationClock, useConcertClock } from "@/lib/concert-clock";
import { Busy, ErrorNotice } from "./common";
import { RecommendationCard } from "./recommendation-card";
import styles from "./personalization.module.css";

export default function Picker({
  close,
  catalogOnly,
  onAsk,
}: {
  close: () => void;
  catalogOnly: boolean;
  onAsk?: (title: string) => void;
}) {
  const { t, locale } = useI18n();
  const [saved] = useState(readPreferences);
  const [prefs, setPrefs] = useState(saved ?? defaults);
  const [remember, setRemember] = useState(!!saved);
  const [storageError, setStorageError] = useState(false);
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof recommend>
  > | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const clock = useConcertClock();

  useLayoutEffect(() => {
    const el = dialog.current!;
    // Close while still attached so the browser returns focus to the trigger.
    el.showModal();
    return () => {
      request.current?.abort();
      el.close();
    };
  }, []);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.scrollTop = 0;
    el.querySelector("h2")?.focus();
  }, [result, pending]);

  const update = (patch: Partial<Preferences>) =>
    setPrefs({ ...prefs, ...patch });
  function forget() {
    setRemember(false);
    setStorageError(!storePreferences(null));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (request.current || !workspaceIsActive()) return;
    const controller = new AbortController();
    request.current = controller;
    if (remember) setStorageError(!storePreferences(prefs));
    setPending(true);
    setError(null);
    try {
      const data = await recommend(
        prefs,
        locale,
        controller.signal,
        catalogOnly,
      );
      if (!controller.signal.aborted) setResult(data);
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const timeLabels = {
    any: t("Mọi ngày", "Any day"),
    today: t("Hôm nay", "Today"),
    weekend: t("Cuối tuần này", "This weekend"),
    week: t("7 ngày tới", "Next 7 days"),
    month: t("30 ngày tới", "Next 30 days"),
    evening: t("Từ 18h · 30 ngày tới", "From 6 pm · next 30 days"),
  };
  const accessLabels = {
    any: t("Không lọc", "Any"),
    verified: t("Có thông tin đã xác minh", "Verified access information"),
    wheelchair: t("Có đề cập đến xe lăn", "Mentions wheelchair access"),
  };
  const admissionLabels = {
    any: t("Tất cả", "Any"),
    free: t("Miễn phí", "Free"),
    paid: t("Trả phí", "Paid"),
  };
  const picks = result
    ? selectPicks(
        result.items,
        prefs,
        result.query,
        Math.max(observationClock(clock), result.receivedAt),
      )
    : [];
  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="pick-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className={styles.top}>
        <span>
          <Sparkles size={18} aria-hidden="true" /> EventLink{" "}
          {catalogOnly ? "Catalog" : "AI"}
        </span>
        <button type="button" aria-label={t("Đóng", "Close")} onClick={close}>
          <X size={20} />
        </button>
      </header>
      <h2 id="pick-title" tabIndex={-1}>
        {result
          ? t("Gợi ý dành cho bạn", "Your picks")
          : t("Bạn muốn đi đâu?", "Where to next?")}
      </h2>
      {storageError && (
        <p role="alert">
          {t(
            "Không thể xác nhận thay đổi bộ nhớ. Hãy kiểm tra dữ liệu trang web trên thiết bị.",
            "Storage change unconfirmed. Check site data on this device.",
          )}
        </p>
      )}
      {pending ? (
        <Busy label={t("Đang tìm sự kiện phù hợp…", "Looking for matches…")} />
      ) : result ? (
        <div className={styles.results}>
          <div className={styles.actions}>
            <button
              type="button"
              className="button secondary small"
              onClick={() => setResult(null)}
            >
              <SlidersHorizontal size={16} />
              {t("Đổi lựa chọn", "Edit filters")}
            </button>
            <span>
              {[
                prefs.city,
                timeLabels[prefs.time],
                ...prefs.categories.map((c) => categoryLabel(c, locale)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <p role="status">
            {result.aiFailed &&
              t(
                "AI không phản hồi. Đã dùng bộ lọc danh mục. ",
                "AI unavailable. Using catalog filters. ",
              )}
            {result.issue ? searchNotice(result.issue,locale==="vi")+" " : result.incomplete &&
              t(
                "Chỉ kiểm tra được một phần danh mục. ",
                "Only part of the catalog was checked. ",
              )}
            {picks.length
              ? t(
                  "Kiểm tra lại giá và tình trạng vé tại nguồn trước khi đi.",
                  "Recheck prices and availability at the source before going.",
                )
              : result.incomplete || result.aiFailed ? null : t(
                  "Chưa tìm thấy lịch có nguồn phù hợp. Thử mở rộng ngày hoặc bỏ giới hạn giá.",
                  "No sourced schedule matched. Try more dates or remove the price limit.",
                )}
          </p>
          {picks.map((pick) => (
            <RecommendationCard
              key={pick.event.id}
              pick={pick}
              prefs={prefs}
              onAsk={
                onAsk &&
                (() => {
                  close();
                  onAsk(pick.event.title);
                })
              }
            />
          ))}
        </div>
      ) : (
        <form className={styles.form} onSubmit={submit} autoComplete="off">
          <div className={styles.pair}>
            <label className="field">
              <span>
                <MapPin size={16} />
                {t("Thành phố", "City")}
              </span>
              <input
                list="pick-cities"
                value={prefs.city}
                maxLength={100}
                placeholder={t("Mọi thành phố", "All cities")}
                onChange={(e) => update({ city: e.target.value })}
              />
              <datalist id="pick-cities">
                {[
                  "Hà Nội",
                  "TP. Hồ Chí Minh",
                  "Đà Nẵng",
                  "Huế",
                  "Đà Lạt",
                  "Cần Thơ",
                  "Hải Phòng",
                  "Nha Trang",
                ].map((city) => (
                  <option key={city} value={city} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span>
                <CalendarDays size={16} />
                {t("Thời gian rảnh", "Free time")} (UTC+7)
              </span>
              <select
                value={prefs.time}
                onChange={(e) =>
                  update({ time: e.target.value as Preferences["time"] })
                }
              >
                {times.map((key) => (
                  <option key={key} value={key}>
                    {timeLabels[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset>
            <legend>{t("Thể loại yêu thích", "Favorite categories")}</legend>
            <div className={styles.chips}>
              {categories.map((c) => {
                const active = prefs.categories.includes(c);
                return (
                  <button
                    type="button"
                    aria-pressed={active}
                    key={c}
                    onClick={() =>
                      update({
                        categories: active
                          ? prefs.categories.filter((v) => v !== c)
                          : [...prefs.categories, c],
                      })
                    }
                  >
                    {categoryLabel(c, locale)}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className={styles.pair}>
            <label className="field">
              {t("Loại vé", "Admission")}
              <select
                value={prefs.admission}
                onChange={(e) =>
                  update({
                    admission: e.target.value as Preferences["admission"],
                  })
                }
              >
                {admissions.map((key) => (
                  <option key={key} value={key}>
                    {admissionLabels[key]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {t("Giá vé tối đa", "Max ticket price")} (VND)
              <input
                type="number"
                inputMode="numeric"
                min={prefs.admission === "paid" ? 1 : 0}
                max={1000000000}
                placeholder={t("Không giới hạn", "No limit")}
                value={prefs.budget}
                onChange={(e) => {
                  if (/^\d{0,10}$/.test(e.target.value))
                    update({ budget: e.target.value });
                }}
              />
            </label>
          </div>
          <label className="field">
            {t("Nhu cầu tiếp cận", "Accessibility")}
            <select
              value={prefs.access}
              onChange={(e) =>
                update({ access: e.target.value as Preferences["access"] })
              }
            >
              {accessOptions.map((key) => (
                <option key={key} value={key}>
                  {accessLabels[key]}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.privacy}>
            <div className={styles.actions}>
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) =>
                    e.target.checked ? setRemember(true) : forget()
                  }
                />
                {t(
                  "Ghi nhớ lựa chọn trên thiết bị này",
                  "Remember filters on this device",
                )}
              </label>
              {(remember || storageError) && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    forget();
                    setPrefs(defaults);
                  }}
                >
                  {t("Xóa sở thích", "Delete preferences")}
                </button>
              )}
            </div>
            <p>
              {catalogOnly
                ? t("Chỉ dùng danh mục. ", "Catalog only. ")
                : t(
                    "Bộ lọc tìm kiếm được gửi đến AI và danh mục. ",
                    "Search filters are shared with AI and the catalog. ",
                  )}
              {t(
                "Bộ lọc tiếp cận chỉ được áp dụng trên thiết bị.",
                "Accessibility is filtered only on this device.",
              )}
            </p>
          </div>
          {Boolean(error) && <ErrorNotice error={error} />}
          <div className={styles.footer}>
            <Link href="/assistant" onClick={close}>
              {t("Trò chuyện với AI", "Chat with AI")}
            </Link>
            <button className="button primary" type="submit">
              {t("Tìm gợi ý", "Show matches")} <ArrowRight size={18} />
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
