"use client";

import { useEffect, useRef, useState, type FC } from "react";

/**
 * StoreLocator — OpenUI 用カスタムコンポーネント。
 *
 * Tailwind CSS + Leaflet.js（CDN）で作った「店舗検索風」UI を、
 * OpenUI のチャット内にレンダリングする。
 *
 * 設計上のポイント:
 *  - Leaflet は window に依存するため必ずクライアントで動かす（"use client"）。
 *  - Leaflet 本体は npm 依存にせず CDN（unpkg）から読み込み、
 *    next/script の onLoad で window.L が準備できたら地図を初期化する。
 *    これにより package.json への依存追加を回避できる。
 *  - 複数インスタンスで同じ <Script> を二重読み込みしないよう、
 *    グローバルなロード状態（moduleScope の Promise）で排他する。
 *  - 地図コンテナには明示的な高さを与えないと Leaflet のタイルが崩れるため、
 *    map-wrapper / #map ともに height を固定する。
 */

// ---- Leaflet CDN 動的ロード（アプリ全体で1回だけ） --------------------------
/**
 * Leaflet は CDN から読み込むため @types/leaflet に依存しない。
 * コンポーネント内で使う範囲の最小限の型だけを宣言する。
 */
type LeafletMap = {
  setView: (center: [number, number], zoom: number) => void;
  panTo: (center: [number, number]) => void;
  remove: () => void;
};
type LeafletMarker = { addTo: (m: LeafletMap) => LeafletMarker } & {
  bindPopup: (html: string) => LeafletMarker;
};
type LeafletTileLayer = { addTo: (m: LeafletMap) => void };
type LeafletModule = {
  map: (el: HTMLElement, opts: Record<string, unknown>) => LeafletMap;
  tileLayer: (
    url: string,
    opts: Record<string, unknown>
  ) => LeafletTileLayer;
  marker: (latlng: [number, number]) => LeafletMarker;
};

declare global {
  interface Window {
    L?: LeafletModule;
  }
}

const LEAFLET_CSS =
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

let leafletReady: Promise<void> | null = null;

/** Leaflet の CSS と JS を CDN から1回だけ読み込む。 */
function loadLeaflet(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.L) return Promise.resolve();
  if (leafletReady) return leafletReady;

  leafletReady = new Promise<void>((resolve, reject) => {
    // CSS（未読み込みなら追加）
    if (
      !document.querySelector(`link[href="${LEAFLET_CSS}"]`)
    ) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }

    // JS（未読み込みなら追加）
    if (document.querySelector(`script[src="${LEAFLET_JS}"]`)) {
      // 既にタグはあるが window.L まだ → ポーリングで待つ
      waitForL(resolve, reject);
      return;
    }

    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => waitForL(resolve, reject);
    script.onerror = () =>
      reject(new Error("Leaflet の読み込みに失敗しました"));
    document.head.appendChild(script);
  });

  return leafletReady;
}

/** window.L が生えるまで lightweight にポーリング。 */
function waitForL(resolve: () => void, reject: (e: unknown) => void) {
  const start = Date.now();
  const tick = () => {
    if (window.L) {
      resolve();
    } else if (Date.now() - start > 8000) {
      reject(new Error("Leaflet の初期化がタイムアウトしました"));
    } else {
      setTimeout(tick, 50);
    }
  };
  tick();
}

// ---- 店舗データ型 ----------------------------------------------------------
export type Store = {
  name: string;
  address: string;
  phone: string;
  hours: string;
  /** [緯度, 経度] */
  latlng: [number, number];
  status?: string;
  badge?: string;
};

// ---- プレゼンテーション: 店舗カード ----------------------------------------
const StoreCard: FC<{ store: Store; active: boolean; onClick: () => void }> = ({
  store,
  active,
  onClick,
}) => (
  <li>
    <article
      onClick={onClick}
      className={`group cursor-pointer rounded-2xl border p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
        active
          ? "border-indigo-400 bg-indigo-50/40"
          : "border-slate-200 bg-white hover:border-indigo-300"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {store.name}
          </h3>
          {store.status && (
            <p className="mt-0.5 text-xs font-medium text-indigo-600">
              {store.status}
            </p>
          )}
        </div>
        {store.badge && (
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
            {store.badge}
          </span>
        )}
      </div>

      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex gap-3">
          <dt className="flex w-20 shrink-0 items-center gap-1.5 text-slate-500">
            <span aria-hidden>📍</span> 住所
          </dt>
          <dd className="text-slate-700">{store.address}</dd>
        </div>
        <div className="flex gap-3">
          <dt className="flex w-20 shrink-0 items-center gap-1.5 text-slate-500">
            <span aria-hidden>📞</span> 電話
          </dt>
          <dd>
            <a
              href={`tel:${store.phone.replace(/-/g, "")}`}
              className="text-slate-700 hover:text-indigo-600 hover:underline"
            >
              {store.phone}
            </a>
          </dd>
        </div>
        <div className="flex gap-3">
          <dt className="flex w-20 shrink-0 items-center gap-1.5 text-slate-500">
            <span aria-hidden>🕒</span> 営業
          </dt>
          <dd className="text-slate-700">{store.hours}</dd>
        </div>
      </dl>
    </article>
  </li>
);

// ---- 地図エリア（Leaflet を直接操作） ---------------------------------------
const MapArea: FC<{ stores: Store[]; focusIndex: number }> = ({
  stores,
  focusIndex,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<{
    remove: () => void;
    setView: (c: [number, number], z: number) => void;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 地図の初期化（Leaflet ロード後に1回）
  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then(() => {
        if (cancelled || !containerRef.current || !window.L) return;
        // 既に初期化済みならスキップ
        if (mapInstance.current) return;
        const center: [number, number] = stores[0]?.latlng ?? [
          35.681236, 139.767125,
        ];
        const map = window.L.map(containerRef.current, {
          center,
          zoom: 14,
          scrollWheelZoom: true,
        });
        window.L.tileLayer(
          "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          }
        ).addTo(map);

        stores.forEach((s) => {
          window.L!.marker(s.latlng)
            .addTo(map)
            .bindPopup(
              `<strong>${s.name}</strong><br>${s.address}`
            );
        });

        mapInstance.current = {
          remove: () => map.remove(),
          setView: (c, z) => map.setView(c, z),
        };
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "地図の読み込みに失敗しました");
      });

    return () => {
      cancelled = true;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // カード選択で地図をその店舗へ寄せる
  useEffect(() => {
    const target = stores[focusIndex];
    if (target && mapInstance.current) {
      mapInstance.current.setView(target.latlng, 15);
    }
  }, [focusIndex, stores]);

  return (
    <div className="map-wrapper h-full min-h-[360px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {error ? (
        <div className="flex h-full items-center justify-center p-6 text-center text-sm text-rose-600">
          {error}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="leaflet-target h-full min-h-[360px] w-full"
          role="img"
          aria-label="店舗地図"
        />
      )}
    </div>
  );
};

// ---- 親コンポーネント（OpenUI の component として渡す本体） -----------------
export type StoreLocatorProps = {
  stores?: Store[];
  title?: string;
  description?: string;
};

const DEFAULT_STORES: Store[] = [
  {
    name: "東京駅中央店",
    address: "〒100-0005 東京都千代田区丸の内1-9-1",
    phone: "03-1234-5678",
    hours: "10:00 - 21:00（年中無休）",
    latlng: [35.681236, 139.767125],
    status: "営業中",
    badge: "本店",
  },
  {
    name: "銀座サテライト店",
    address: "〒104-0061 東京都中央区銀座4-6-1",
    phone: "03-9876-5432",
    hours: "11:00 - 20:00（土日休）",
    latlng: [35.6721, 139.7639],
    status: "本日 19:00 閉店",
  },
];

export function StoreLocator({
  stores = DEFAULT_STORES,
  title = "店舗検索",
  description = "店舗を選ぶと地図がその位置へ寄ります。",
}: StoreLocatorProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  return (
    <div className="rounded-2xl bg-slate-100 p-4 text-slate-800">
      <header className="mb-4">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        )}
      </header>

      <div className="flex flex-col gap-4 lg:flex-row lg:h-[560px]">
        {/* 左: 店舗リスト */}
        <section className="lg:w-2/5 lg:overflow-y-auto lg:pr-1" aria-label="店舗一覧">
          <ul className="space-y-3">
            {stores.map((s, i) => (
              <StoreCard
                key={`${s.name}-${i}`}
                store={s}
                active={i === activeIndex}
                onClick={() => setActiveIndex(i)}
              />
            ))}
          </ul>
        </section>

        {/* 右: 地図 */}
        <section className="lg:w-3/5" aria-label="地図">
          <MapArea stores={stores} focusIndex={activeIndex} />
        </section>
      </div>
    </div>
  );
}

export default StoreLocator;
