"use client";

import { useLayoutEffect, useState, type MouseEvent } from "react";
import type { EventCategory, SearchEventsResponse } from "@/contracts/eventlink";
import type { ConcertFilters, ConcertPage } from "./concerts";
import type { MapSnapshot } from "./event-map";
import type { DiscoveryFilters } from "./discovery";

export type CatalogPage = ConcertPage & { all: boolean };
export type ConcertRequest = {
  filters: ConcertFilters;
  cursors: (string | null)[];
  revision: number;
};

export type Lists = {
  map: MapSnapshot;
  discover: {
    keyword: string;
    city: string;
    dateFrom: string;
    dateTo: string;
    budget: string;
    free: boolean;
    access: boolean;
    category?: EventCategory;
    advanced: boolean;
    result: SearchEventsResponse | null;
    localFilters: DiscoveryFilters;
    searchPage: number;
  };
  catalog: {
    city?: string;
    free?: boolean;
    concertRail?: boolean;
    category: string;
    page: CatalogPage | null;
    first: ConcertPage["items"];
  };
  concerts: {
    draft: ConcertFilters;
    request: ConcertRequest;
    localFilters: DiscoveryFilters;
    data: ConcertPage | null;
  };
};

type ReturnPoint = Partial<Lists> & {
  key: number;
  from: string;
  to: string;
  y: number;
  linkIndex: number;
  rail: number;
  tabs: number;
};

// Only an opaque key enters history. Queries, cursor stacks and already validated
// responses stay in this tab's JS heap for the most recent list → detail trip.
const active: Partial<Lists> = {};
let saved: ReturnPoint | undefined;
let sequence = 0;

export function clearListReturn() {
  saved = undefined;
}

export function useRememberList<K extends keyof Lists>(name: K, value: Lists[K]) {
  useLayoutEffect(() => {
    active[name] = value;
    return () => { delete active[name]; };
  }, [name, value]);
}

export function rememberEventLink(e: MouseEvent<HTMLElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey ||
      e.altKey || !(e.target instanceof Element)) return;
  const link = e.target.closest<HTMLAnchorElement>('a[href^="/events/"]');
  if (!link || link.target === "_blank") return;
  if (!active.discover && !active.concerts && !active.map) {
    // The same event can also be opened from e.g. Watchlist.
    clearListReturn();
    return;
  }
  const key = ++sequence;
  try {
    history.replaceState({ ...history.state, eventListKey: key }, "");
  } catch {
    // A browser may throttle history writes. Keep native navigation usable.
    clearListReturn();
    return;
  }
  saved = {
    ...active, key, from: location.pathname, to: link.pathname, y: window.scrollY,
    linkIndex: eventLinks(link.pathname).indexOf(link),
    rail: document.querySelector(".reel-track")?.scrollLeft ?? 0,
    tabs: document.querySelector(".catalog-tabs")?.scrollLeft ?? 0,
  };
}

function eventLinks(path: string) {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href^="/events/"]'))
    .filter(link => link.pathname === path);
}

// Next may render the destination before committing its URL to window.location.
export function eventOrigin(id: string) {
  return saved?.to === "/events/" + encodeURIComponent(id) ? saved.from : undefined;
}

export function useListReturn() {
  const [point] = useState(() =>
    saved && saved.key === history.state?.eventListKey && saved.from === location.pathname
      ? saved : undefined,
  );
  useLayoutEffect(() => {
    if (!point) return;
    // The restored rows render synchronously. Run after Next's focus/scroll pass.
    const frame = requestAnimationFrame(() => {
      eventLinks(point.to)[point.linkIndex]?.focus({ preventScroll: true });
      document.querySelector(".reel-track")?.scrollTo({ left: point.rail, behavior: "instant" });
      document.querySelector(".catalog-tabs")?.scrollTo({ left: point.tabs, behavior: "instant" });
      window.scrollTo({ top: point.y, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [point]);
  return point;
}
