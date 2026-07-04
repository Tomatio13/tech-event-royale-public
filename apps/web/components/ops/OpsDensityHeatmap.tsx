"use client";

import type { DensityReport } from "@/lib/ops/types";

/**
 * POC15: /ops 要素3 — 密度ヒートマップ（density-map Skill 実行結果）。
 *
 * 日（縦）× 都道府県（横）の件数を色の濃淡で表現し、
 * 過密（hot）/ 手薄（cold）を付記する。
 */

// 都道府県 code → 日本語表示（主要なもののみ・それ以外は code のまま）
const PREF_LABEL: Record<string, string> = {
  online: "Online",
  tokyo: "東京",
  osaka: "大阪",
  kanagawa: "神奈川",
  aichi: "愛知",
  fukuoka: "福岡",
  kyoto: "京都",
  hokkaido: "北海道",
  chiba: "千葉",
  saitama: "埼玉",
  hyogo: "兵庫",
  okayama: "岡山",
  unknown: "未設定",
};

const PREF_ORDER = [
  "online",
  "tokyo",
  "osaka",
  "kanagawa",
  "aichi",
  "fukuoka",
  "kyoto",
  "hokkaido",
  "chiba",
  "saitama",
  "hyogo",
  "okayama",
] as const;

function prefLabel(code: string): string {
  return PREF_LABEL[code] ?? code;
}

// 件数 → 背景色クラス（hot_threshold 超えで赤系）
function cellClass(count: number, hotThreshold: number): string {
  if (count === 0) return "bg-slate-100/70 text-slate-300";
  if (count >= hotThreshold) return "bg-red-500 text-white font-bold";
  const ratio = count / hotThreshold;
  if (ratio >= 0.7) return "bg-orange-300 text-slate-800";
  if (ratio >= 0.4) return "bg-amber-200 text-slate-700";
  return "bg-amber-50 text-slate-600";
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, "0");
  const dow = ["日", "月", "火", "水", "木", "金", "土"][d.getDay()];
  return `${day}(${dow})`;
}

export function OpsDensityHeatmap({ report }: { report: DensityReport | null }) {
  if (!report) {
    return (
      <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
        <div className="mb-4 border-b border-slate-200/80 pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Density Map
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">🗺️</span>
            密度ヒートマップ
          </h3>
        </div>
        <p className="text-sm text-black/40">読み込み中...</p>
      </section>
    );
  }

  if (report.warning) {
    return (
      <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
        <div className="mb-4 border-b border-slate-200/80 pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Density Map
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">🗺️</span>
            密度ヒートマップ
          </h3>
        </div>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {report.warning}
        </p>
      </section>
    );
  }

  if (report.reason === "no_events" || report.reason === "computation_failed") {
    return (
      <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
        <div className="mb-4 border-b border-slate-200/80 pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Density Map
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">🗺️</span>
            密度ヒートマップ
          </h3>
        </div>
        <p className="text-sm text-black/40">
          {report.reason === "no_events"
            ? "該当期間にイベントがありません。"
            : report.warning ?? "密度計算に失敗しました。"}
        </p>
      </section>
    );
  }

  // matrix が空・未定義の安全ガード（レース・フォールバック失敗対策）
  const matrix = report.matrix ?? {};
  if (Object.keys(matrix).length === 0) {
    return (
      <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
        <div className="mb-4 border-b border-slate-200/80 pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Density Map
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">🗺️</span>
            密度ヒートマップ
          </h3>
        </div>
        <p className="text-sm text-black/40">データがありません。</p>
      </section>
    );
  }

  const dates = Object.keys(matrix).sort();
  // 表示順を固定: Online, 東京, 大阪, ... , 未設定
  const prefectureTotals: Record<string, number> = {};
  for (const prefs of Object.values(matrix)) {
    for (const [pref, count] of Object.entries(prefs)) {
      prefectureTotals[pref] = (prefectureTotals[pref] ?? 0) + count;
    }
  }
  const presentPrefectures = new Set(Object.keys(prefectureTotals));
  const orderedPrefectures = PREF_ORDER.filter((pref) =>
    presentPrefectures.has(pref),
  );
  const remainingPrefectures = [...presentPrefectures]
    .filter((pref) => pref !== "unknown" && !PREF_ORDER.includes(pref as (typeof PREF_ORDER)[number]))
    .sort((a, b) => prefectureTotals[b] - prefectureTotals[a]);
  const orderedWithUnknownLast = [
    ...orderedPrefectures,
    ...remainingPrefectures,
    ...(presentPrefectures.has("unknown") ? ["unknown"] : []),
  ];
  const prefectures = presentPrefectures.has("unknown")
    ? [
        ...orderedWithUnknownLast.filter((pref) => pref !== "unknown").slice(0, 9),
        "unknown",
      ]
    : orderedWithUnknownLast.slice(0, 10);

  return (
    <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-4 flex items-center justify-between border-b border-slate-200/80 pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Density Map
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">🗺️</span>
            密度ヒートマップ
          </h3>
        </div>
        <span className="text-xs text-slate-400">
          {report.period.start} 〜 {report.period.end} · 総{report.totalEvents}件
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-1 text-center text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 bg-white/70 px-2 text-left text-[10px] font-bold text-slate-400">
                日
              </th>
              {prefectures.map((pref) => (
                <th
                  key={pref}
                  className="w-12 min-w-12 whitespace-nowrap px-1 py-1 text-[10px] font-semibold text-slate-500"
                >
                  {prefLabel(pref)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dates.map((date) => (
              <tr key={date}>
                <td className="sticky left-0 whitespace-nowrap bg-white/70 px-2 text-left text-[10px] text-slate-500">
                  {formatDateShort(date)}
                </td>
                {prefectures.map((pref) => {
                  const count = matrix[date]?.[pref] ?? 0;
                  return (
                    <td
                      key={pref}
                      className={`h-8 w-12 min-w-12 rounded-md ${cellClass(count, report.hotThreshold)}`}
                      title={`${date} ${prefLabel(pref)}: ${count}件`}
                    >
                      {count > 0 ? count : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {report.hotCells?.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-bold text-red-600">
            ⚠ 過密セル（{report.hotThreshold}件以上）
          </p>
          <ul className="space-y-1">
            {report.hotCells.slice(0, 5).map((cell) => (
              <li
                key={`${cell.date}-${cell.prefecture}`}
                className="text-xs text-slate-600"
              >
                {formatDateShort(cell.date)} {prefLabel(cell.prefecture)}:
                <span className="ml-1 font-bold text-red-600">
                  {cell.count}件
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
