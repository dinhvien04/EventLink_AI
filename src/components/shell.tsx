"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Compass,
  Music2,
  Sparkles,
  Bookmark,
  Wallet,
  ChartNoAxesCombined,
  Leaf,
  Globe2,
  Menu,
  X,
  Zap,
  ArrowUpRight,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/locale";
import { WorkspacePrivacy } from "./workspace-privacy";
import { NotificationCenter } from "./notification-center";

export function Shell({ children }: { children: ReactNode }) {
  const { locale, t, setLocale, lowData, toggleLowData } = useI18n();
  const pathname = usePathname();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [workspaceErased, setWorkspaceErased] = useState(false);
  const items = [
    { href: "/", icon: Compass, label: t("Khám phá", "Discover") },
    { href: "/concerts", icon: Music2, label: "Concerts" },
    {
      href: "/assistant",
      icon: Sparkles,
      label: t("Trợ lý AI", "AI Assistant"),
    },
    { href: "/watchlist", icon: Bookmark, label: t("Theo dõi", "Watchlist") },
    { href: "/planner", icon: Wallet, label: t("Ngân sách", "Budget planner") },
    {
      href: "/impact",
      icon: ChartNoAxesCombined,
      label: t("Tác động", "Resource impact"),
    },
  ];
  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">
        {t("Bỏ qua điều hướng", "Skip to content")}
      </a>
      <header
        className="topbar"
        onKeyDown={(event) => {
          if (!menu || event.key !== "Escape" || event.defaultPrevented ||
              event.target instanceof Element && event.target.closest("dialog")) return;
          event.preventDefault();
          setMenu(false);
          menuButton.current?.focus();
        }}
      >
        <div className="topbar-inner">
          <Link href="/" className="brand" aria-label="EventLink AI">
            <span className="brand-mark">
              <Leaf size={22} strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span>
              EventLink<span className="brand-ai"> AI</span>
            </span>
          </Link>
          <nav
            className="desktop-nav"
            aria-label={t("Điều hướng chính", "Main navigation")}
          >
            {items.map(({ href, icon: Icon, label }) => (
              <Link
                key={href}
                href={href}
                className={
                  pathname === href ||
                  (href === "/" && pathname.startsWith("/events")) ||
                  (href === "/concerts" && pathname.startsWith("/concerts/"))
                    ? "nav-link active"
                    : "nav-link"
                }
                aria-current={
                  pathname === href ||
                  (href === "/concerts" && pathname.startsWith("/concerts/"))
                    ? "page"
                    : undefined
                }
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
          <div className="top-actions">
            {!workspaceErased && <NotificationCenter />}
            <button
              type="button"
              className="icon-action"
              aria-pressed={lowData}
              title={t("Chế độ tiết kiệm dữ liệu", "Data saver")}
              onClick={toggleLowData}
            >
              <Zap size={17} aria-hidden="true" />
              <span className="sr-only">
                {t("Tiết kiệm dữ liệu", "Data saver")}
              </span>
            </button>
            <button
              type="button"
              className="language-button"
              onClick={() => setLocale(locale === "vi" ? "en" : "vi")}
              aria-label={t(
                "VI — Chuyển sang tiếng Anh",
                "EN — Switch to Vietnamese",
              )}
            >
              <Globe2 size={17} aria-hidden="true" />{" "}
              {locale === "vi" ? "VI" : "EN"}
            </button>
            <button
              type="button"
              ref={menuButton}
              className="menu-toggle icon-action"
              onClick={() => setMenu(!menu)}
              aria-expanded={menu}
              aria-controls="mobile-nav"
              aria-label={
                menu ? t("Đóng menu", "Close menu") : t("Mở menu", "Open menu")
              }
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {menu && (
          <nav
            id="mobile-nav"
            className="mobile-nav"
            aria-label={t("Điều hướng chính", "Main navigation")}
          >
            {items.map(({ href, icon: Icon, label }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMenu(false)}
                aria-current={
                  pathname === href ||
                  (href === "/concerts" && pathname.startsWith("/concerts/"))
                    ? "page"
                    : undefined
                }
              >
                <Icon size={19} aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main id="main-content" className="main-container" tabIndex={-1}>
        {workspaceErased ? (
          <div className="panel" role="status">
            {t("Không gian làm việc đã được đặt lại.", "Workspace reset.")}
          </div>
        ) : (
          children
        )}
      </main>
      <footer className="footer">
        <div>
          <Link href="/" className="footer-brand">
            EventLink AI
          </Link>
          <span>
            {t(
              "Cơ hội dễ tiếp cận hơn, mỗi chuyến đi đáng giá hơn.",
              "More accessible opportunities, every trip counts.",
            )}
          </span>
        </div>
        <WorkspacePrivacy onErased={() => setWorkspaceErased(true)} />
        <Link href="/assistant">
          {t("Hỏi AI", "Ask AI")} <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </footer>
    </div>
  );
}
