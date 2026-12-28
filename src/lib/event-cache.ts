"use client";
import { useSyncExternalStore } from "react";
import type { Event } from "@/contracts/eventlink";
import { isEvent } from "./validate";
import { workspaceIsActive } from "./api";
const key = "eventlink-retrieved-events-v1";
const changed = "eventlink-events-changed";
function read(): string {
  try {
    return sessionStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}
function decode(raw: string): Event[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isEvent) : [];
  } catch {
    return [];
  }
}
function subscribe(cb: () => void) {
  window.addEventListener(changed, cb);
  return () => window.removeEventListener(changed, cb);
}
export function cacheEvents(events: Event[]) {
  if (!workspaceIsActive()) return;
  const merged = new Map(
    [...decode(read()), ...events].map((event) => [event.id, event]),
  );
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify([...merged.values()].slice(-40)),
    );
  } catch {
    /* storage unavailable; no fake data fallback */
  }
  window.dispatchEvent(new window.Event(changed));
}
/** Call only after confirmed server erasure. Never delete unrelated
 * session/local preferences. Report storage failure rather than claim success. */
export function clearEventCache(): boolean {
  let cleared = false;
  try {
    sessionStorage.removeItem(key);
    cleared = sessionStorage.getItem(key) === null;
  } catch {
    // Browser storage can be blocked; the caller displays a local-only warning.
  }
  window.dispatchEvent(new window.Event(changed));
  return cleared;
}
export function useCachedEvent(id: string | undefined): Event | undefined {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  return decode(raw).find((event) => event.id === id);
}
