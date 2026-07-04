"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DiscoveryEvent } from "@/lib/discovery/types";

type LeafletMap = {
  remove: () => void;
  setView: (center: [number, number], zoom: number) => void;
};
type LeafletMarker = { addTo: (m: LeafletMap) => LeafletMarker } & {
  bindPopup: (html: string) => LeafletMarker;
};
type LeafletTileLayer = { addTo: (m: LeafletMap) => void };
type LeafletModule = {
  map: (el: HTMLElement, opts: Record<string, unknown>) => LeafletMap;
  tileLayer: (url: string, opts: Record<string, unknown>) => LeafletTileLayer;
  marker: (latlng: [number, number]) => LeafletMarker;
};

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const MAX_MAP_EVENTS = 12;
const TOKYO_STATION: [number, number] = [35.681236, 139.767125];

let leafletReady: Promise<void> | null = null;

function loadLeaflet(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if ((window as typeof window & { L?: LeafletModule }).L) return Promise.resolve();
  if (leafletReady) return leafletReady;

  leafletReady = new Promise<void>((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }

    if (document.querySelector(`script[src="${LEAFLET_JS}"]`)) {
      waitForLeaflet(resolve, reject);
      return;
    }

    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => waitForLeaflet(resolve, reject);
    script.onerror = () => reject(new Error("Leaflet の読み込みに失敗しました"));
    document.head.appendChild(script);
  });

  return leafletReady;
}

function waitForLeaflet(resolve: () => void, reject: (error: unknown) => void) {
  const startedAt = Date.now();
  const tick = () => {
    if ((window as typeof window & { L?: LeafletModule }).L) {
      resolve();
    } else if (Date.now() - startedAt > 8000) {
      reject(new Error("Leaflet の初期化がタイムアウトしました"));
    } else {
      window.setTimeout(tick, 50);
    }
  };
  tick();
}

function dominantCenter(events: DiscoveryEvent[]): [number, number] {
  if (events.length === 0) {
    return TOKYO_STATION;
  }

  const grouped = new Map<
    string,
    { count: number; latSum: number; lonSum: number }
  >();

  for (const event of events) {
    if (typeof event.lat !== "number" || typeof event.lon !== "number") continue;
    const key = event.area || "unknown";
    const current = grouped.get(key) ?? { count: 0, latSum: 0, lonSum: 0 };
    current.count += 1;
    current.latSum += event.lat;
    current.lonSum += event.lon;
    grouped.set(key, current);
  }

  if (grouped.size === 0) {
    return TOKYO_STATION;
  }

  let bestKey = "";
  let bestCount = -1;
  for (const [key, value] of grouped.entries()) {
    if (value.count > bestCount) {
      bestKey = key;
      bestCount = value.count;
    }
  }

  const best = grouped.get(bestKey);
  if (!best || best.count === 0) {
    return TOKYO_STATION;
  }

  return [best.latSum / best.count, best.lonSum / best.count];
}

type DiscoveryEventMapProps = {
  events: DiscoveryEvent[];
};

export function DiscoveryEventMap({ events }: DiscoveryEventMapProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<LeafletMap | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mappedEvents = useMemo(
    () =>
      events
        .filter(
          (event) =>
            event.area !== "オンライン" &&
            typeof event.lat === "number" &&
            typeof event.lon === "number",
        )
        .slice(0, MAX_MAP_EVENTS),
    [events],
  );

  const hiddenCount = Math.max(
    events.filter(
      (event) =>
        event.area !== "オンライン" &&
        typeof event.lat === "number" &&
        typeof event.lon === "number",
    ).length - mappedEvents.length,
    0,
  );

  useEffect(() => {
    let cancelled = false;

    if (!mapRef.current || mappedEvents.length === 0) {
      if (instanceRef.current) {
        instanceRef.current.remove();
        instanceRef.current = null;
      }
      return;
    }

    loadLeaflet()
      .then(() => {
        const leaflet = (window as typeof window & { L?: LeafletModule }).L;
        if (cancelled || !mapRef.current || !leaflet) return;

        if (instanceRef.current) {
          instanceRef.current.remove();
          instanceRef.current = null;
        }

        const center = dominantCenter(mappedEvents);

        const map = leaflet.map(mapRef.current, {
          center,
          zoom: 11,
          scrollWheelZoom: true,
        });

        leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);

        for (const event of mappedEvents) {
          const latlng: [number, number] = [event.lat!, event.lon!];
          leaflet.marker(latlng)
            .addTo(map)
            .bindPopup(
              `<a href="${event.url}" target="_blank" rel="noreferrer"><strong>${event.title}</strong></a><br>${event.area}<br>${event.startDate}`,
            );
        }

        instanceRef.current = map;
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "地図の表示に失敗しました。",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [mappedEvents]);

  return (
    <section className="rounded-[28px] border border-white/70 bg-white/84 p-5 shadow-[0_22px_60px_rgba(15,23,42,0.07)] backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Event Map
          </p>
          <h3 className="mt-2 text-lg font-semibold tracking-[-0.03em] text-slate-950">
            開催地マップ
          </h3>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          最大 {MAX_MAP_EVENTS} 件
        </span>
      </div>

      <p className="mt-3 text-sm leading-6 text-slate-600">
        表示中イベントのうち、オンライン以外かつ座標付きのイベントだけを地図に出しています。
      </p>

      <div className="mt-4 overflow-hidden rounded-[24px] border border-slate-200 bg-slate-50">
        {error ? (
          <div className="flex min-h-[280px] items-center justify-center p-6 text-center text-sm text-rose-600">
            {error}
          </div>
        ) : mappedEvents.length === 0 ? (
          <div className="flex min-h-[280px] items-center justify-center p-6 text-center text-sm text-slate-500">
            表示対象に地図化できるオフラインイベントがありません。
          </div>
        ) : (
          <div ref={mapRef} className="leaflet-target min-h-[280px] w-full" />
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-500">
        <span className="rounded-full bg-slate-100 px-3 py-1 font-medium">
          地図表示 {mappedEvents.length} 件
        </span>
        {hiddenCount > 0 ? (
          <span className="rounded-full bg-slate-100 px-3 py-1 font-medium">
            上限超過 {hiddenCount} 件
          </span>
        ) : null}
      </div>
    </section>
  );
}
