"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ArrowUpRight, RotateCw, X } from "lucide-react";
import { useI18n } from "@/i18n/locale";

export function Skeleton() {
  return (
    <div aria-hidden="true" className="skeleton">
      <i />
      <i />
      <i />
    </div>
  );
}
export function Toast({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-atomic="true" className={"feedback " + className}>
      {children && (
        <>
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>{children}</span>
        </>
      )}
    </div>
  );
}
export function Hint({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const [dismissed, setDismissed] = useState(false);
  return (
    <span
      className="hint"
      onKeyDown={(e) => {
        if (e.key === "Escape") setDismissed(true);
      }}
      onMouseEnter={() => setDismissed(false)}
      onFocus={() => setDismissed(false)}
    >
      {children}
      {!dismissed && <span aria-hidden="true">{label}</span>}
    </span>
  );
}
export function Recovery({ retry }: { retry?: () => void }) {
  const { t } = useI18n();
  return (
    <section className="recovery">
      <span aria-hidden="true">{retry ? <X size={76} /> : 404}</span>
      <h1>
        {retry
          ? t("Chưa thể mở trang", "This page could not load")
          : t("Không tìm thấy trang", "Page not found")}
      </h1>
      <p>
        {retry
          ? t(
              "Thử tải lại trang hoặc quay về tìm sự kiện.",
              "Try loading again or return to discovery.",
            )
          : t(
              "Đường dẫn này không còn khả dụng. Tìm sự kiện khác trong danh mục.",
              "This link is unavailable. Find another event in the catalog.",
            )}
      </p>
      <div className="action-row">
        {retry && (
          <button className="button secondary" onClick={retry}>
            <RotateCw size={17} aria-hidden="true" />
            {t("Thử lại", "Try again")}
          </button>
        )}
        <Link className="button primary" href="/">
          {t("Về trang khám phá", "Back to discovery")}
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
