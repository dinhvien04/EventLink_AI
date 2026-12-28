"use client";
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Locale } from "@/contracts/eventlink";

type I18n = {
  locale: Locale;
  t: (vi: string, en: string) => string;
  lowData: boolean;
  setLocale: (locale: Locale) => void;
  toggleLowData: () => void;
};
const Context = createContext<I18n | null>(null);
const event = "eventlink-preferences";
function subscribe(callback: () => void) {
  window.addEventListener(event, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(event, callback);
    window.removeEventListener("storage", callback);
  };
}
function get(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
const localeSnapshot = () =>
  get("eventlink-locale") === "en" ? ("en" as const) : ("vi" as const);
const lowDataSnapshot = () => get("eventlink-low-data") === "true";
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* preference storage may be restricted */
  }
  window.dispatchEvent(new Event(event));
}
export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(
    subscribe,
    localeSnapshot,
    () => "vi" as const,
  );
  const lowData = useSyncExternalStore(subscribe, lowDataSnapshot, () => false);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.lowData = String(lowData);
  }, [locale, lowData]);
  return (
    <Context.Provider
      value={{
        locale,
        t: (vi, en) => (locale === "vi" ? vi : en),
        lowData,
        setLocale: (value) => save("eventlink-locale", value),
        toggleLowData: () => save("eventlink-low-data", String(!lowData)),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing LocaleProvider");
  return value;
}
