"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * チャット内蔵イベント地図コンポーネント（Leaflet + OpenStreetMap）。
 *
 * DiscoveryEventMap.tsx と同じ Leaflet 動的ロード機構を使うが、
 * チャットの GenUI に渡すための軽量版。イベントマーカー＋ポップアップ
 * （タイトル・時間・申込）を描画する。event-day-plan Skill の結果表示用。
 */

type MapEvent = {
  title: string;
  place: string;
  lat: number;
  lng: number;
  startedAt: string;
  url?: string;
  fill: string;
};

type EventMapProps = {
  title?: string;
  events?: MapEvent[];
};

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
const MAX_MAP_EVENTS = 20;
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

function dominantCenter(events: MapEvent[]): [number, number] {
  if (events.length === 0) return TOKYO_STATION;
  let latSum = 0;
  let lonSum = 0;
  for (const e of events) {
    latSum += e.lat;
    lonSum += e.lng;
  }
  return [latSum / events.length, lonSum / events.length];
}

export function EventMap({ title, events }: EventMapProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<LeafletMap | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mappedEvents = useMemo(
    () => (events ?? []).slice(0, MAX_MAP_EVENTS),
    [events],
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

        leaflet.tileLayer(
          "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          },
        ).addTo(map);

        for (const e of mappedEvents) {
          const latlng: [number, number] = [e.lat, e.lng];
          const link = e.url
            ? `<a href="${e.url}" target="_blank" rel="noreferrer"><strong>${e.title}</strong></a>`
            : `<strong>${e.title}</strong>`;
          leaflet
            .marker(latlng)
            .addTo(map)
            .bindPopup(`${link}<br>${e.startedAt}<br>${e.place} | 申込 ${e.fill}`);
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
    <section className="rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm">
      {title ? (
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
            {mappedEvents.length} 件
          </span>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {error ? (
          <div className="flex min-h-[220px] items-center justify-center p-4 text-center text-sm text-rose-600">
            {error}
          </div>
        ) : mappedEvents.length === 0 ? (
          <div className="flex min-h-[220px] items-center justify-center p-4 text-center text-sm text-slate-500">
            表示対象のイベントがありません。
          </div>
        ) : (
          <div ref={mapRef} className="leaflet-target min-h-[220px] w-full" />
        )}
      </div>
    </section>
  );
}
