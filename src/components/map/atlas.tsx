"use client";

import L from "leaflet";
import type { MultiPolygon } from "geojson";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { LocateFixed, Focus, Layers, Minus, Plus, Scan } from "lucide-react";
import { useI18n } from "@/i18n/locale";
import { groupPoints, type Position, type VenuePoint } from "@/lib/event-map";
import { categoryLabel } from "@/lib/event-labels";
import land from "./land.json";
import styles from "./map.module.css";

export type Pin = {
  id: string;
  title: string;
  category: string;
  point: VenuePoint;
};
export type View = { lat: number; lng: number; zoom: number };
type Props = {
  pins: Pin[];
  selected?: string;
  hovered?: string;
  onSelect?: (id?: string) => void;
  onReset?: () => void;
  initial?: View;
  onView?: (view: View) => void;
  origin?: Position;
  radius?: number;
  mini?: boolean;
};
// GeoNames city labels (CC BY 4.0), kept separate from venue positions.
const labels: [string, number, number, number][] = [
  ["Hà Nội", 21.0245, 105.84117, 4],
  ["Đà Nẵng", 16.06778, 108.22083, 4],
  ["TP. Hồ Chí Minh", 10.82302, 106.62965, 4],
  ["Nha Trang", 12.24507, 109.19432, 5],
  ["Vinh", 18.67337, 105.69232, 5],
  ["Cần Thơ", 10.03711, 105.78825, 6],
  ["Huế", 16.4619, 107.59546, 7],
  ["Hải Phòng", 20.86481, 106.68345, 7],
  ["Buôn Ma Thuột", 12.66747, 108.03775, 7],
];
const symbols: Record<string, string> = {
  concert: "♫",
  culture: "✦",
  community: "◎",
  sports: "⚽",
  esports: "✚",
  exhibition: "◈",
  education: "✎",
  career: "▣",
  other: "●",
};
function home(map: L.Map) {
  map.fitBounds(
    [
      [8, 102],
      [23.6, 110],
    ],
    { animate: false, padding: [16, 16], maxZoom: 6 },
  );
}
function latlng(p: Position): L.LatLngTuple {
  return [p.latitude, p.longitude];
}
export default function Atlas({
  pins,
  selected,
  hovered,
  onSelect,
  onReset,
  initial,
  onView,
  origin,
  radius,
  mini,
}: Props) {
  const { t, locale } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const badges = useRef(new Map<string, HTMLElement>());
  const [map, setMap] = useState<L.Map>();
  const [street, setStreet] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [start] = useState(initial);
  const [zoom, setZoom] = useState(5);
  const focus = pins.find((p) => p.id === selected)?.point;
  const lat = focus?.latitude,
    lng = focus?.longitude;
  useEffect(() => {
    const node = host.current!;
    const m = L.map(node, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      minZoom: 4,
      maxZoom: 18,
      zoomSnap: 0.25,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      inertia: false,
      maxBounds: [
        [1, 94],
        [30, 123],
      ],
      maxBoundsViscosity: 1,
    });
    if (start) m.setView([start.lat, start.lng], start.zoom);
    else home(m);
    const redraw = () => setZoom(m.getZoom());
    redraw();
    m.on("zoomend", redraw);
    const resize = new ResizeObserver(() =>
      m.invalidateSize({ animate: false }),
    );
    resize.observe(node);
    setMap(m);
    return () => {
      resize.disconnect();
      m.remove();
    };
  }, [start]);
  useEffect(() => {
    if (!map || !onView || origin) return;
    const changed = () =>
      onView({
        lat: map.getCenter().lat,
        lng: map.getCenter().lng,
        zoom: map.getZoom(),
      });
    map.on("moveend", changed);
    return () => {
      map.off("moveend", changed);
    };
  }, [map, onView, origin]);
  useEffect(() => {
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    if (street) {
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        updateWhenIdle: true,
        keepBuffer: 0,
      })
        .on("tileerror", () => {
          setStreet(false);
          setTileError(true);
        })
        .addTo(layer);
    } else {
      land.forEach((coordinates, i) =>
        L.geoJSON({ type: "MultiPolygon", coordinates } as MultiPolygon, {
          interactive: false,
          style: {
            color: i ? "#91af79" : "#394351",
            weight: i ? 1.4 : 0.7,
            fillColor: i ? "#344934" : "#212535",
            fillOpacity: 1,
          },
        }).addTo(layer),
      );
    }
    return () => {
      layer.remove();
    };
  }, [map, street]);
  useEffect(() => {
    if (!map || street) return;
    const layer = L.layerGroup().addTo(map);
    // Place text around the actual projected pins without moving the city
    // anchor. Avoid layout reads while dragging or zooming the map.
    const points = pins.map(({ point }) => map.project(latlng(point), zoom));
    for (const [name, y, x, min] of labels) {
      if (zoom < min) continue;
      const anchor = map.project([y, x], zoom);
      const width = 12 + name.length * 9;
      const shift = [0, 42, -42].find((offset) =>
        points.every(
          (p) =>
            p.x < anchor.x - width * 0.15 - 28 ||
            p.x > anchor.x + width * 0.85 + 28 ||
            Math.abs(p.y - anchor.y - offset) > 37,
        ),
      );
      if (shift === undefined) continue;
      const text = document.createElement("span");
      if (shift) {
        text.dataset.shifted = "true";
        text.style.translate = "0 " + shift + "px";
      }
      text.textContent = name;
      L.marker([y, x], {
        interactive: false,
        keyboard: false,
        zIndexOffset: -1000,
        icon: L.divIcon({
          html: text,
          className: styles.place,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    }
    return () => {
      layer.remove();
    };
  }, [map, zoom, street, pins]);
  useEffect(() => {
    if (!map || !origin || !radius) return;
    const circle = L.circle(latlng(origin), {
      radius: radius * 1000,
      color: "#75e2ff",
      weight: 2,
      fillOpacity: 0.1,
      interactive: false,
    }).addTo(map);
    map.fitBounds(circle.getBounds(), { animate: false, padding: [20, 20] });
    return () => {
      circle.remove();
    };
  }, [map, origin, radius]);
  useEffect(() => {
    if (!map || lat === undefined || lng === undefined) return;
    map.setView([lat, lng], Math.max(map.getZoom(), mini ? 10 : 11), {
      animate: false,
    });
  }, [map, lat, lng, selected, mini]);
  useEffect(() => {
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const lookup = badges.current;
    const projected = pins.map((pin) => {
      const point = map.project(latlng(pin.point), zoom);
      return { pin, x: point.x, y: point.y };
    });
    for (const group of groupPoints(projected)) {
      const pin = group.find((p) => p.pin.id === selected)?.pin ?? group[0].pin;
      const multi = group.length > 1;
      const badge = document.createElement("span");
      badge.textContent = multi
        ? String(group.length)
        : Object.hasOwn(symbols, pin.category)
          ? symbols[pin.category]
          : "●";
      for (const member of group) lookup.set(member.pin.id, badge);
      badge.dataset.kind = multi ? "cluster" : pin.category;
      if (selected === pin.id) badge.dataset.active = "true";
      const title = multi
        ? group.length + t(" sự kiện", " events")
        : categoryLabel(pin.category, locale) + " · " + pin.title;
      const marker = L.marker(latlng(pin.point), {
        title,
        keyboard: !!onSelect,
        interactive: !!onSelect,
        icon: L.divIcon({
          className: styles.pin,
          html: badge,
          iconSize: [40, 40],
        }),
      }).addTo(layer);
      marker.getElement()?.setAttribute("aria-label", title);
      if (onSelect)
        marker.on("click", () => {
          const bounds = L.latLngBounds(group.map((p) => latlng(p.pin.point)));
          if (
            multi &&
            zoom < 18 &&
            !bounds.getNorthEast().equals(bounds.getSouthWest())
          ) {
            map.fitBounds(bounds, {
              maxZoom: 18,
              animate: false,
              padding: [50, 50],
            });
          } else {
            // Tapping a stack at the same venue cycles through distinct shows.
            const index = group.findIndex((p) => p.pin.id === selected);
            onSelect(group[(index + 1) % group.length].pin.id);
          }
        });
    }
    return () => {
      lookup.clear();
      layer.remove();
    };
  }, [map, zoom, pins, selected, onSelect, t, locale]);
  useEffect(() => {
    const badge = hovered && badges.current.get(hovered);
    if (!badge) return;
    badge.setAttribute("data-highlight", "true");
    return () => {
      badge.removeAttribute("data-highlight");
    };
  }, [hovered, map, zoom, pins, selected, onSelect, t, locale]);
  function fitPins() {
    if (!map || !pins.length) return;
    onSelect?.();
    map.fitBounds(L.latLngBounds(pins.map((p) => latlng(p.point))), {
      maxZoom: 14,
      paddingTopLeft: [32, 62],
      paddingBottomRight: [62, 62],
      animate: false,
    });
  }
  return (
    <div className={styles.atlas}>
      <div
        className={styles.surface}
        ref={host}
        role="region"
        aria-label={t("Bản đồ Việt Nam", "Map of Vietnam")}
      />
      <div className={styles.zoom}>
        <button
          type="button"
          aria-label={t("Phóng to", "Zoom in")}
          onClick={() => map?.zoomIn(1, { animate: false })}
        >
          <Plus size={18} />
        </button>
        <button
          type="button"
          aria-label={t("Thu nhỏ", "Zoom out")}
          onClick={() => map?.zoomOut(1, { animate: false })}
        >
          <Minus size={18} />
        </button>
        <button
          type="button"
          aria-label={t("Xem toàn quốc", "Show Vietnam")}
          title={t("Xem toàn quốc", "Show Vietnam")}
          onClick={() => {
            if (map) home(map);
            onReset?.();
          }}
        >
          <Scan size={18} />
        </button>
        {origin && (
          <button
            type="button"
            aria-label={t("Về vị trí của tôi", "Recenter on me")}
            onClick={() => {
              onSelect?.();
              map?.panTo(latlng(origin), { animate: false });
            }}
          >
            <LocateFixed size={18} />
          </button>
        )}
        {!mini && (
          <button
            type="button"
            disabled={!map || !pins.length}
            aria-label={t("Vừa khung các ghim", "Fit results")}
            title={t("Vừa khung các ghim", "Fit results")}
            onClick={fitPins}
          >
            <Focus size={18} />
          </button>
        )}
      </div>
      <button
        type="button"
        className={styles.layer}
        aria-pressed={street}
        title={t(
          "Bật sẽ tải ô bản đồ vùng đang xem từ OpenStreetMap",
          "Loads tiles for this area from OpenStreetMap",
        )}
        onClick={() => {
          setStreet(!street);
          setTileError(false);
        }}
      >
        <Layers size={16} />
        {street
          ? t("Bản đồ tối", "Dark map")
          : t("Đường phố · OSM", "Streets · OSM")}
      </button>
      {tileError && (
        <small className={styles.tileError} role="status">
          {t("Không tải được lớp đường phố", "Street tiles unavailable")}
        </small>
      )}
      <div className={styles.credit}>
        {(street ||
          pins.some(
            (p) =>
              new URL(p.point.sourceUrl).hostname === "www.openstreetmap.org",
          )) && (
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap contributors
          </a>
        )}
        {!street && (
          <>
            <a
              href="https://www.naturalearthdata.com/"
              target="_blank"
              rel="noreferrer"
            >
              Natural Earth
            </a>{" "}
            ·{" "}
            <a
              href="https://www.geonames.org/"
              target="_blank"
              rel="noreferrer"
            >
              GeoNames
            </a>{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY 4.0
            </a>
          </>
        )}
      </div>
    </div>
  );
}
