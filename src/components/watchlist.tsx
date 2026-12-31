"use client";
import { WatchTimeline } from "./watch-timeline";
import { useEffect, useRef, useState } from "react";
import {Toast} from "./feedback";
import Link from "next/link";
import { Bookmark, Clock3, Trash2, RefreshCw, Pause, Play } from "lucide-react";
import {
  API_PATHS,
  type WatchNotification,
  type WatchRecord,
} from "@/contracts/eventlink";
import { apiRequest, workspaceIsActive } from "@/lib/api";
import { inboxChangedEvent, inboxReadEvent, readReceipt } from "@/lib/notifications";
import {
  applyNotificationRead,
  isNotificationReadFor,
  notificationReadPath,
} from "@/lib/notification-read";
import { isWatchChangeFor, watchChangeBody } from "@/lib/watch-change";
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
  const [reading, setReading] = useState<string | null>(null);
  const [readError, setReadError] = useState<{
    id: string;
    error: unknown;
  } | null>(null);
  const [change, setChange] = useState<{
    id: string;
    enabled: boolean;
    consent: boolean;
  } | null>(null);
  const [changing, setChanging] = useState(false);
  const [changeError, setChangeError] = useState<unknown>(null);
  const [changeNotice, setChangeNotice] = useState<{
    title: string;
    enabled: boolean;
  } | null>(null);
  const changeTrigger = useRef<HTMLButtonElement | null>(null);
  // Ref closes the same-render double-submit window; all other mutations
  // respect it while PATCH is pending.
  const changeLock = useRef(false);
  const busy = loading || deleting !== null || reading !== null || changing;
  function cancelChange() {
    setChange(null);
    setChangeError(null);
  }
  async function submitChange(record: WatchRecord) {
    if (
      busy ||
      changeLock.current ||
      !workspaceIsActive() ||
      !change?.consent ||
      change.id !== record.id ||
      record.enabled === change.enabled
    )
      return;
    changeLock.current = true;
    setChanging(true);
    setChangeError(null);
    setChangeNotice(null);
    try {
      const result = await apiRequest(
        API_PATHS.watchlist,
        isWatchChangeFor(record, change.enabled),
        {
          method: "PATCH",
          body: JSON.stringify(watchChangeBody(record.id, change.enabled)),
        },
      );
      if (!workspaceIsActive()) return;
      setRecords((old) =>
        old.map((item) => (item.id === record.id ? result.watch : item)),
      );
      setChangeNotice({
        title: result.watch.eventTitle,
        enabled: result.watch.enabled,
      });
      cancelChange();
      // Restore keyboard focus after the inline confirmation disappears,
      // without stealing it from another control (e.g. privacy dialog).
      requestAnimationFrame(() => {
        if (workspaceIsActive() && document.activeElement === document.body)
          changeTrigger.current?.focus();
      });
    } catch (e) {
      setChangeError(e);
    } finally {
      changeLock.current = false;
      setChanging(false);
    }
  }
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
    const syncRead = (event: Event) => {
      const receipt = readReceipt(event);
      if (receipt && workspaceIsActive()) setNotifications(old => applyNotificationRead(old, {notification:receipt}));
    };
    window.addEventListener(inboxReadEvent,syncRead);
    return () => { controller.abort(); window.removeEventListener(inboxReadEvent,syncRead); };
  }, []);
  async function refresh() {
    if (busy || changeLock.current) return;
    cancelChange();
    setChangeNotice(null);
    setLoading(true);
    setReadError(null);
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
    if (busy || changeLock.current) return;
    cancelChange();
    setChangeNotice(null);
    setDeleting(id);
    setReadError(null);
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
        window.dispatchEvent(new Event(inboxChangedEvent));
      } else throw new Error("Deletion not confirmed");
    } catch (e) {
      setMutationError(e);
    } finally {
      setDeleting(null);
    }
  }
  async function markRead(notification: WatchNotification) {
    if (busy || changeLock.current || notification.readAt !== null) return;
    setReading(notification.id);
    setReadError(null);
    try {
      const response = await apiRequest(
        notificationReadPath,
        isNotificationReadFor(notification.id),
        { method: "PATCH", body: JSON.stringify({ id: notification.id }) },
      );
      setNotifications((old) => applyNotificationRead(old, response));
      window.dispatchEvent(new CustomEvent(inboxReadEvent,{detail:response.notification}));
    } catch (error) {
      setReadError({ id: notification.id, error });
    } finally {
      setReading(null);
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
            disabled={busy}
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
        {!loading && !error && records.length > 0 && <WatchTimeline records={records} />}
        <Toast className="watch-change-status">
          {changeNotice &&
            changeNotice.title +
              " · " +
              (changeNotice.enabled
                ? t("Đã tiếp tục theo dõi", "Watch resumed")
                : t("Đã tạm dừng theo dõi", "Watch paused"))}
        </Toast>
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
                      : t("Đã tạm dừng", "Paused")}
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
                  {record.enabled
                    ? dateTime(record.nextCheckAt, locale)
                    : t("Đang tạm dừng", "Paused")}
                </p>
                {record.changes.length > 0 && (
                  <ul>
                    {record.changes.map((change, i) => (
                      <li key={i}>{change}</li>
                    ))}
                  </ul>
                )}
                <Sources evidence={record.evidence} />
                <div className="action-row watch-actions">
                  <button
                    type="button"
                    className="button secondary small"
                    aria-expanded={change?.id === record.id}
                    disabled={busy}
                    onClick={(event) => {
                      changeTrigger.current = event.currentTarget;
                      if (change?.id === record.id) {
                        cancelChange();
                        return;
                      }
                      setChangeNotice(null);
                      setChangeError(null);
                      setChange({
                        id: record.id,
                        enabled: !record.enabled,
                        consent: false,
                      });
                    }}
                  >
                    {record.enabled ? (
                      <Pause size={16} aria-hidden="true" />
                    ) : (
                      <Play size={16} aria-hidden="true" />
                    )}
                    {record.enabled
                      ? t("Tạm dừng", "Pause watch")
                      : t("Tiếp tục", "Resume watch")}
                  </button>
                  <button
                    type="button"
                    className="button danger small"
                    disabled={busy}
                    onClick={() => void remove(record.id)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    {deleting === record.id
                      ? t("Đang xóa…", "Removing…")
                      : t("Bỏ theo dõi", "Remove watch")}
                  </button>
                </div>
                {change?.id === record.id && (
                  <div className="watch-confirm">
                    <strong>
                      {change.enabled
                        ? t("Tiếp tục theo dõi?", "Resume monitoring?")
                        : t("Tạm dừng theo dõi?", "Pause monitoring?")}
                    </strong>
                    <p className="muted">
                      {change.enabled
                        ? t(
                            "Cho phép dịch vụ tiếp tục kiểm tra và ghi nhận thông báo trong ứng dụng khi có thay đổi được xác nhận.",
                            "Allow the service to resume checks and store in-app notifications for confirmed changes.",
                          )
                        : t(
                            "Tạm dừng theo dõi cho mục này. Thông báo đã lưu vẫn được giữ lại.",
                            "Pause monitoring for this watch. Previously stored notifications remain.",
                          )}
                    </p>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={change.consent}
                        disabled={busy}
                        onChange={(e) =>
                          setChange({ ...change, consent: e.target.checked })
                        }
                      />
                      {change.enabled
                        ? t(
                            "Tôi đồng ý tiếp tục theo dõi.",
                            "I consent to resume monitoring.",
                          )
                        : t(
                            "Tôi đồng ý tạm dừng theo dõi.",
                            "I consent to pause monitoring.",
                          )}
                    </label>
                    {Boolean(changeError) && (
                      <>
                        <p className="muted">
                          {t(
                            "Chưa xác nhận thay đổi; trạng thái hiển thị được giữ nguyên.",
                            "Change not confirmed; displayed state is unchanged.",
                          )}
                        </p>
                        <ErrorNotice error={changeError} />
                      </>
                    )}
                    <div className="action-row">
                      <button
                        type="button"
                        className="button primary small"
                        disabled={busy || !change.consent}
                        onClick={() => void submitChange(record)}
                      >
                        {changing
                          ? t("Đang lưu…", "Saving…")
                          : changeError
                            ? t("Thử lại thay đổi", "Retry change")
                            : change.enabled
                              ? t("Xác nhận tiếp tục", "Confirm resume")
                              : t("Xác nhận tạm dừng", "Confirm pause")}
                      </button>
                      <button
                        type="button"
                        className="button secondary small"
                        disabled={busy}
                        onClick={() => {
                          cancelChange();
                          changeTrigger.current?.focus();
                        }}
                      >
                        {t("Hủy", "Cancel")}
                      </button>
                    </div>
                    {changing && (
                      <p className="muted" role="status">
                        {t(
                          "Đang chờ xác nhận từ máy chủ…",
                          "Waiting for server confirmation…",
                        )}
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
      {!loading && !error && (
        <section className="panel">
          <div className="section-heading">
            <h2>{t("Thông báo trong ứng dụng", "In-app notifications")}</h2>
            {notifications !== undefined && (
              <span className="status-badge" role="status">
                {notifications.filter((n) => n.readAt === null).length}{" "}
                {t("chưa đọc", "unread")}
              </span>
            )}
          </div>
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
                  <div className="source-title">
                    <h3>{n.title}</h3>
                    <span
                      className={
                        "status-badge " +
                        (n.readAt === null ? "notification-unread" : "")
                      }
                    >
                      {n.readAt === null
                        ? t("Chưa đọc", "Unread")
                        : t("Đã đọc", "Read")}
                    </span>
                  </div>
                  <small>
                    {t("Đã ghi nhận trong ứng dụng", "Stored in app")} ·{" "}
                    {dateTime(n.observedAt, locale)}
                  </small>
                  <p>
                    {n.oldValue ?? t("Chưa rõ", "Unknown")} → {n.newValue}
                  </p>
                  <Sources evidence={n.evidence} />
                  {n.readAt !== null ? (
                    <small>
                      {t("Đọc lúc", "Read at")}: {dateTime(n.readAt, locale)}
                    </small>
                  ) : (
                    <button
                      type="button"
                      className="button secondary small"
                      disabled={busy}
                      aria-label={
                        t("Đánh dấu đã đọc: ", "Mark as read: ") + n.title
                      }
                      onClick={() => void markRead(n)}
                    >
                      {reading === n.id
                        ? t("Đang đánh dấu…", "Marking…")
                        : t("Đánh dấu đã đọc", "Mark as read")}
                    </button>
                  )}
                  {readError?.id === n.id && (
                    <div>
                      <p className="muted">
                        {t(
                          "Chưa xác nhận đã đọc; thông báo vẫn chưa đọc.",
                          "Read state was not confirmed; the notification remains unread.",
                        )}
                      </p>
                      <ErrorNotice error={readError.error} />
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
