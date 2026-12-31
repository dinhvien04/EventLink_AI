"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Navigation } from "lucide-react";
import type { CatalogSearchResponse, Event } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import {
  directions,
  mappedPage,
  mergeSchedules,
  venuePoint,
  type MapEvent,
} from "@/lib/event-map";
import { SourceLink } from "../common";
import styles from "./map.module.css";

const Atlas = dynamic(() => import("./atlas"), { ssr: false });

export function Venue({ event, now }: { event: Event; now: number }) {
  const { t } = useI18n();
  const [located, setLocated] = useState<MapEvent>();
  const direct = venuePoint(event, now);
  const known = !!direct;
  useEffect(() => {
    if (known || !event.city || !event.venue) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function lookup() {
      let cursor: string | undefined;
      for (let i = 0; i < 4; i++) {
        const page: CatalogSearchResponse = await mappedPage(
          signal,
          cursor,
          event.city ?? undefined,
        );
        if (signal.aborted) return;
        const match = page.events.find((e) => e.id === event.id);
        if (match) {
          setLocated(mergeSchedules([event], [match])[0]);
          break;
        }
        if (!page.nextCursor || page.nextCursor === cursor) break;
        cursor = page.nextCursor;
      }
    }
    // Location is an optional projection. Never infer coordinates from an address.
    void lookup().catch(() => {});
    return () => controller.abort();
  }, [known, event]);
  const point = direct ?? (located && venuePoint(located, now));
  return (
    <section className="panel">
      <h3>{t("Địa điểm tổ chức", "Event venue")}</h3>
      <p className="muted">
        {[event.venue, event.city, event.country].filter(Boolean).join(", ") ||
          t("Chưa rõ", "Unknown")}
      </p>
      {point ? (
        <>
          <div className={styles.mini}>
            <Atlas
              pins={[
                {
                  id: event.id,
                  title: event.title,
                  category: event.category,
                  point,
                },
              ]}
              selected={event.id}
              mini
            />
          </div>
          <div className={styles.actions}>
            <a
              target="_blank"
              rel="noreferrer"
              className="button primary small"
              href={directions(point)}
            >
              <Navigation size={16} />
              {t("Chỉ đường", "Directions")}
            </a>
            <SourceLink url={point.sourceUrl}>
              {t("Nguồn tọa độ", "Coordinate source")}
            </SourceLink>
          </div>
        </>
      ) : (
        <p className="muted">
          {t(
            "Chưa có tọa độ đã xác minh cho địa điểm này.",
            "No verified coordinates for this venue.",
          )}
        </p>
      )}
    </section>
  );
}
