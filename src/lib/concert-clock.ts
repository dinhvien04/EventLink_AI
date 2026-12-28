"use client";
import { useSyncExternalStore } from "react";
function subscribe(callback: () => void) {
  const timer = window.setInterval(callback, 10000);
  return () => window.clearInterval(timer);
}
// Use the upper end of each 10-second window so freshness never rounds age
// down. The initial SSR snapshot does not assert a current timestamp.
const windowMs = 10000;
const snapshot = () =>
  Math.floor(Date.now() / windowMs) * windowMs + windowMs - 1;
// For validating evidence timestamps, use the lower bound instead. A source
// within the current clock bucket can be shown after the next tick, but a
// source in the future can never appear confirmed merely due to rounding.
export const observationClock = (upperBound: number) =>
  Math.max(0, upperBound - (windowMs - 1));
const serverSnapshot = () => 0;
export function useConcertClock() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
