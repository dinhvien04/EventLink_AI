"use client";
import { useRef, useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { eraseWorkspace } from "@/lib/api";
import { discardDraft } from "@/lib/trip-draft";
import { storePreferences } from "@/lib/preferences";
import { clearEventCache } from "@/lib/event-cache";
import { ErrorNotice } from "./common";

export function WorkspacePrivacy({ onErased }: { onErased: () => void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(true);
  const submitting = useRef(false);

  function open() {
    setConsent(false);
    setError(null);
    dialog.current?.showModal();
    cancelButton.current?.focus();
  }
  function close() {
    if (submitting.current) return;
    if (confirmed) {
      // A fresh Discover document has no automatic private workspace fetch.
      // Never remount the previous private page after confirmed erasure.
      window.location.replace("/");
      return;
    }
    setConsent(false);
    setError(null);
    dialog.current?.close();
  }
  async function confirm() {
    if (!consent || submitting.current || confirmed) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await eraseWorkspace();
      discardDraft();
      const cleared = clearEventCache();
      setCacheCleared(storePreferences(null) && cleared);
      onErased();
      setConfirmed(true);
      // Focus the only next action when the dialog switches to confirmation.
      requestAnimationFrame(() => returnButton.current?.focus());
    } catch (err) {
      setError(err);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="text-button privacy-trigger"
        type="button"
        onClick={open}
      >
        <ShieldCheck size={17} aria-hidden="true" />
        {t("Quyền riêng tư", "Workspace privacy")}
      </button>
      <dialog
        ref={dialog}
        className="privacy-dialog"
        aria-labelledby="privacy-title"
        aria-describedby="privacy-description"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        {confirmed ? (
          <>
            <h2 id="privacy-title">
              {t("Đã xóa không gian làm việc", "Workspace erased")}
            </h2>
            <p id="privacy-description" role="status">
              {t(
                "Máy chủ đã xác nhận xóa dữ liệu riêng của phiên này. Nội dung trong giao diện đã được đặt lại.",
                "The server confirmed erasure of this session’s private workspace. The current interface has been reset.",
              )}
            </p>
            {!cacheCleared && (
              <p className="notice caution" role="alert">
                {t(
                  "Không thể xác nhận xóa bộ nhớ đệm trong trình duyệt. Hãy xóa dữ liệu trang web trong cài đặt trình duyệt.",
                  "Browser cache removal could not be confirmed. Clear this site’s data in your browser settings.",
                )}
              </p>
            )}
            <button
              ref={returnButton}
              className="button primary"
              onClick={close}
              type="button"
            >
              {t("Về trang khám phá", "Return to Discover")}
            </button>
          </>
        ) : (
          <>
            <h2 id="privacy-title">
              {t("Xóa không gian làm việc?", "Erase workspace?")}
            </h2>
            <p id="privacy-description">
              {t(
                "Hành động này không thể hoàn tác. Máy chủ sẽ xóa dữ liệu riêng gắn với phiên hiện tại:",
                "This action cannot be undone. The server will erase private data associated with your current session:",
              )}
            </p>
            <ul className="privacy-list">
              <li>
                {t(
                  "Danh sách theo dõi và thông báo trong ứng dụng (kể cả trạng thái đã đọc).",
                  "Watches and in-app notifications, including their read state.",
                )}
              </li>
              <li>
                {t(
                  "Bản ghi tác động tài nguyên đã lưu, phiên máy chủ và bộ đếm hạn mức riêng gắn với phiên.",
                  "Saved resource-impact records, the server session and its session-specific quota counters.",
                )}
              </li>
              <li>
                {t(
                  "Sau khi máy chủ xác nhận: hội thoại, dữ liệu tìm kiếm đã lưu trong bộ nhớ đệm của tab này cùng sở thích gợi ý trên thiết bị và biểu mẫu/kết quả hiện tại.",
                  "After server confirmation: chat, retrieved-event cache in this tab, saved event preferences on this device and current forms/results.",
                )}
              </li>
            </ul>
            <p className="muted">
              {t(
                "Không xóa danh mục sự kiện công khai, dữ liệu người khác, hạn mức dùng chung hoặc dữ liệu có thể được nhà cung cấp AI lưu giữ. Xóa hội thoại AI chỉ xóa nội dung trong giao diện, không xóa không gian làm việc máy chủ.",
                "This does not erase the public event catalog, other users’ data, shared quota counters or data that the AI provider may retain. Clear chat only removes the local conversation; it does not erase the server workspace.",
              )}
            </p>
            <label className="check-line">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {t(
                "Tôi hiểu và đồng ý xóa vĩnh viễn không gian làm việc của phiên này.",
                "I understand and consent to permanently erasing this session’s workspace.",
              )}
            </label>
            {busy && (
              <p role="status">
                {t(
                  "Đang chờ máy chủ xác nhận xóa…",
                  "Waiting for server confirmation…",
                )}
              </p>
            )}
            {Boolean(error) && (
              <div>
                <p role="status">
                  {t(
                    "Chưa xác nhận xóa. Dữ liệu trong giao diện và bộ nhớ đệm chưa bị xóa bởi thao tác này. Bạn có thể thử lại.",
                    "Erasure is not confirmed. This action has not cleared the interface or cache. You can retry.",
                  )}
                </p>
                <ErrorNotice error={error} />
              </div>
            )}
            <div className="action-row privacy-actions">
              <button
                ref={cancelButton}
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={close}
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                type="button"
                className="button danger"
                disabled={!consent || busy}
                onClick={() => void confirm()}
              >
                <Trash2 size={17} aria-hidden="true" />
                {busy
                  ? t("Đang xóa…", "Erasing…")
                  : error
                    ? t("Thử xóa lại", "Retry erasure")
                    : t("Xóa vĩnh viễn", "Erase permanently")}
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
