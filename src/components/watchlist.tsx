"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, Clock3, Trash2, RefreshCw } from "lucide-react";
import {
  API_PATHS,
  type WatchNotification,
  type WatchRecord,
} from "@/contracts/eventlink";
import { apiRequest } from "@/lib/api";
import { isDeletion, isWatchlist } from "@/lib/validate";
import { useI18n } from "@/i18n/locale";
import { dateTime, displayTicketStatus } from "@/lib/format";
import {
  Busy,
  DiscoverLink,
  Empty,
  ErrorNotice,
  PageHeading,
  Sources,
  TicketBadge,
} from "./common";
export function Watchlist() {
  const { locale, t } = useI18n();
  const [notifications, setNotifications] = useState<
    WatchNotification[] | undefined
  >();
  const [records, setRecords] = useState<WatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(API_PATHS.watchlist, isWatchlist, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setRecords(data.watches);
          setNotifications(data.notifications);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest(API_PATHS.watchlist, isWatchlist);
      setRecords(data.watches);
      setNotifications(data.notifications);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }
  async function remove(id: string) {
    setDeleting(id);
    setMutationError(null);
    try {
      const data = await apiRequest(
        API_PATHS.watchlist + "?id=" + encodeURIComponent(id),
        isDeletion,
        { method: "DELETE" },
      );
      if (data.deleted && data.id === id) {
        setRecords((old) => old.filter((item) => item.id !== id));
        setNotifications((old) => old?.filter((n) => n.watchId !== id));
      } else throw new Error("Deletion not confirmed");
    } catch (e) {
      setMutationError(e);
    } finally {
      setDeleting(null);
    }
  }
  return (
    <>
      <PageHeading
        label={t("Theo dõi thông minh", "Stay informed")}
        title={t("Danh sách theo dõi", "Watchlist")}
        description={t(
          "Theo dõi những cơ hội bạn quan tâm và thông tin thay đổi được dịch vụ xác nhận.",
          "Keep track of opportunities and changes confirmed by the service.",
        )}
        action={
          <button
            className="button secondary"
            type="button"
            onClick={() => void refresh()}
            disabled={loading || deleting !== null}
          >
            <RefreshCw size={17} aria-hidden="true" />
            {t("Làm mới", "Refresh")}
          </button>
        }
      />
      <div className="notice neutral">
        <Bookmark size={20} aria-hidden="true" />
        <p>
          {t(
            "Chỉ bật theo dõi khi bạn đồng ý. Thông báo chỉ trong ứng dụng; không cam kết email, SMS hoặc thời gian thực.",
            "Monitoring requires consent. Alerts are in-app only; no email, SMS or real-time delivery is promised.",
          )}
        </p>
      </div>
      <section className="panel">
        {Boolean(mutationError) && <ErrorNotice error={mutationError} />}
        {loading ? (
          <Busy />
        ) : error ? (
          <ErrorNotice error={error} onRetry={() => void refresh()} />
        ) : !records.length ? (
          <Empty
            title={t("Chưa có sự kiện theo dõi", "No watched events yet")}
            description={t(
              "Mở chi tiết một sự kiện và đồng ý bật theo dõi.",
              "Open an event and consent to creating a watch.",
            )}
            action={<DiscoverLink />}
          />
        ) : (
          <div className="watch-grid">
            {records.map((record) => (
              <article className="watch-card" key={record.id}>
                <div className="event-top">
                  <span className="status-badge">
                    {record.enabled
                      ? t("Đang theo dõi", "Watching")
                      : t("Đã tắt", "Disabled")}
                  </span>
                  <TicketBadge
                    status={displayTicketStatus(
                      record.status,
                      record.lastCheckedAt,
                      record.evidence,
                    )}
                  />
                </div>
                <h3>
                  <Link href={"/events/" + encodeURIComponent(record.eventId)}>
                    {record.eventTitle}
                  </Link>
                </h3>
                <p className="muted">
                  <Clock3 size={16} aria-hidden="true" />{" "}
                  {t("Kiểm tra lần cuối", "Last checked")}:{" "}
                  {dateTime(record.lastCheckedAt, locale)}
                </p>
                <p className="muted">
                  {t("Lần kiểm tra tiếp theo", "Next check")}:{" "}
                  {dateTime(record.nextCheckAt, locale)}
                </p>
                {record.changes.length > 0 && (
                  <ul>
                    {record.changes.map((change, i) => (
                      <li key={i}>{change}</li>
                    ))}
                  </ul>
                )}
                <Sources evidence={record.evidence} />
                <button
                  type="button"
                  className="button danger small"
                  disabled={deleting !== null}
                  onClick={() => void remove(record.id)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  {deleting === record.id
                    ? t("Đang xóa…", "Removing…")
                    : t("Bỏ theo dõi", "Remove watch")}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
      {!loading && !error && (
        <section className="panel">
          <h2>{t("Thông báo trong ứng dụng", "In-app notifications")}</h2>
          {notifications === undefined ? (
            <p className="muted">
              {t(
                "Dịch vụ chưa cung cấp danh sách thông báo.",
                "The service has not provided notification data.",
              )}
            </p>
          ) : notifications.length === 0 ? (
            <p className="muted">
              {t(
                "Chưa có thông báo được ghi nhận.",
                "No stored notifications yet.",
              )}
            </p>
          ) : (
            <div className="source-list">
              {notifications.map((n) => (
                <article key={n.id} className="source-card">
                  <h3>{n.title}</h3>
                  <small>
                    {t("Đã ghi nhận trong ứng dụng", "Stored in app")} ·{" "}
                    {dateTime(n.observedAt, locale)}
                  </small>
                  <p>
                    {n.oldValue ?? t("Chưa rõ", "Unknown")} → {n.newValue}
                  </p>
                  <Sources evidence={n.evidence} />
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
