"use client";

import type { AskFrequencyReport } from "@/lib/ops/types";

/**
 * POC15: /ops 補助要素 — Ask AI 需要サマリ。
 *
 * 高頻度の質問カテゴリ = Skill 化候補。これが DevOps ループの
 * 「何を Skill 化するか」の判断材料として可視化される。
 * topCategory が density のとき、density-map Skill 配信の根拠になる。
 */
const CATEGORY_LABEL: Record<string, string> = {
  density: "密度/過密",
  trend: "推移/傾向",
  conflict: "重なり/衝突",
  location: "場所/開催地",
  search: "検索/絞り込み",
  recommendation: "おすすめ/案内",
  other: "その他",
};

export function OpsAskFrequencyCard({ report }: { report: AskFrequencyReport | null }) {
  if (!report) {
    return (
      <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
        <div className="mb-4 border-b border-slate-200/80 pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Ask AI Demand
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">📈</span>
            Ask AI 需要サマリ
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
            Ask AI Demand
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">📈</span>
            Ask AI 需要サマリ
          </h3>
        </div>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {report.warning}
        </p>
      </section>
    );
  }

  const sorted = [...report.entries].sort((a, b) => b.count - a.count);
  const maxCount = Math.max(...sorted.map((e) => e.count), 1);

  return (
    <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-4 flex items-center justify-between border-b border-slate-200/80 pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
            Ask AI Demand
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
            <span className="text-base">📈</span>
            Ask AI 需要サマリ
          </h3>
        </div>
        <span className="text-xs text-slate-400">直近 {report.total} 件</span>
      </div>

      {report.total === 0 ? (
        <p className="text-sm text-slate-400">まだ質問がありません。</p>
      ) : (
        <ul className="space-y-2.5">
          {sorted.map((entry) => {
            const isTop = entry.category === report.topCategory;
            const ratio = entry.count / maxCount;
            return (
              <li key={entry.category}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                    {isTop && <span className="text-amber-500">★</span>}
                    {CATEGORY_LABEL[entry.category] ?? entry.category}
                  </span>
                  <span className="text-slate-500">
                    {entry.count}件（{(entry.ratio * 100).toFixed(0)}%）
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${isTop ? "bg-amber-500" : "bg-slate-400"}`}
                    style={{ width: `${ratio * 100}%` }}
                  />
                </div>
                {entry.sampleQuery && (
                  <p className="mt-1 truncate text-[10px] text-slate-400">
                    例: {entry.sampleQuery}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {report.topCategory && (
        <p className="mt-3 rounded-lg bg-slate-100/70 px-3 py-2 text-[11px] text-slate-500">
          高頻度カテゴリ: <span className="font-bold text-slate-800">{CATEGORY_LABEL[report.topCategory]}</span>
          （Skill 化候補）
        </p>
      )}
    </section>
  );
}
