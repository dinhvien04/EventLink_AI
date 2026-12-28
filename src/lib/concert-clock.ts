"use client";
import { useSyncExternalStore } from "react";
function subscribe(callback: () => void) {
  const timer = window.setInterval(callback, 10000);
  return () => window.clearInterval(timer);
}
// Use the upper end of each 10-second window so freshness never rounds age
// down. The initial SSR snapshot does not assert a current timestamp.
const snapshot = () => Math.floor(Date.now() / 10000) * 10000 + 9999;
const serverSnapshot = () => 0;
export function useConcertClock() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
