"use client";

import type { FinOpsReport } from "@/lib/ops/types";

/**
 * /ops FinOps セクション — AI エージェント利用のトークン・コスト・生産性可視化。
 *
 * agent_metrics（/api/ops-finops）を元に3点を表示する:
 *   1. 日次トークン消費の推移（input / output 積み上げバー）
 *   2. モデル別の呼び出し数・トークン・推定コスト
 *   3. Skill 別の利用回数（自己改善で配信した Skill の投資対効果）
 */

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

function formatCost(usd: number): string {
  if (usd === 0) return "$0.00";
  if (usd < 0.01) return "<$0.01";
  return `$${usd.toFixed(2)}`;
}

function CardFrame({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-4 border-b border-slate-200/80 pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
          Agent FinOps
        </p>
        <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
          <span className="text-base">💰</span>
          AI 利用トークン・コスト
        </h3>
      </div>
      {children}
    </section>
  );
}

export function OpsFinOpsCard({ report }: { report: FinOpsReport | null }) {
  if (!report) {
    return (
      <CardFrame>
        <p className="text-sm text-black/40">読み込み中...</p>
      </CardFrame>
    );
  }

  if (report.warning) {
    return (
      <CardFrame>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
          {report.warning}
        </p>
      </CardFrame>
    );
  }

  const { totals, daily, byModel, skills } = report;
  const maxDailyTokens = Math.max(
    ...daily.map((d) => d.inputTokens + d.outputTokens),
    1,
  );
  const maxSkillCount = Math.max(...skills.map((s) => s.count), 1);

  return (
    <CardFrame>
      {/* KPI 行 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "呼び出し", value: `${totals.calls}回` },
          { label: "総トークン", value: formatTokens(totals.totalTokens) },
          { label: "推定コスト", value: formatCost(totals.estCostUsd) },
          {
            label: "平均応答",
            value:
              totals.avgDurationMs != null
                ? `${(totals.avgDurationMs / 1000).toFixed(1)}s`
                : "-",
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl bg-slate-100/70 px-3 py-2.5 text-center"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {kpi.label}
            </p>
            <p className="mt-1 text-lg font-semibold tracking-[-0.02em] text-slate-900">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* 日次トークン推移 */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700">
            日次トークン消費（直近 {report.days} 日）
          </span>
          <span className="flex items-center gap-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-sky-500" />
              input {formatTokens(totals.inputTokens)}
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
              output {formatTokens(totals.outputTokens)}
            </span>
          </span>
        </div>
        {daily.length === 0 ? (
          <p className="text-sm text-slate-400">
            まだ計測データがありません。/chat・Ask AI の利用後に蓄積されます。
          </p>
        ) : (
          <div className="flex h-28 items-end gap-1.5">
            {daily.map((bucket) => {
              const total = bucket.inputTokens + bucket.outputTokens;
              const heightRatio = total / maxDailyTokens;
              const outputShare = total > 0 ? bucket.outputTokens / total : 0;
              return (
                <div
                  key={bucket.date}
                  className="group relative flex flex-1 flex-col justify-end"
                  style={{ height: "100%" }}
                >
                  <div
                    className="flex w-full flex-col justify-end overflow-hidden rounded-t-md"
                    style={{
                      height: `${Math.max(heightRatio * 100, total > 0 ? 4 : 0)}%`,
                    }}
                  >
                    <div
                      className="w-full bg-amber-500"
                      style={{ height: `${outputShare * 100}%` }}
                    />
                    <div className="w-full flex-1 bg-sky-500" />
                  </div>
                  <p className="mt-1 truncate text-center text-[9px] text-slate-400">
                    {bucket.date.slice(5)}
                  </p>
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[10px] text-white group-hover:block">
                    {bucket.date}: {formatTokens(total)} tok / {bucket.calls}回
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* モデル別内訳 */}
      {byModel.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold text-slate-700">
            モデル別内訳
          </p>
          <ul className="space-y-1.5">
            {byModel.map((entry) => (
              <li
                key={entry.model}
                className="flex items-center justify-between rounded-xl bg-slate-100/60 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">
                  {entry.model}
                </span>
                <span className="text-slate-500">
                  {entry.calls}回 / in {formatTokens(entry.inputTokens)} / out{" "}
                  {formatTokens(entry.outputTokens)} /{" "}
                  <span className="font-semibold text-slate-700">
                    {formatCost(entry.estCostUsd)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Skill 別利用回数 */}
      <div className="mt-5">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          Skill 別利用回数（自己改善の投資対効果）
        </p>
        {skills.length === 0 ? (
          <p className="text-sm text-slate-400">
            Skill を使った応答はまだありません。
          </p>
        ) : (
          <ul className="space-y-2">
            {skills.map((skill) => (
              <li key={skill.name}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    📖 {skill.name}
                  </span>
                  <span className="text-slate-500">{skill.count}回</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${(skill.count / maxSkillCount) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 rounded-lg bg-slate-100/70 px-3 py-2 text-[11px] leading-5 text-slate-500">
        コストは公開単価表に基づく推定値です。正確な請求額は Cloud Billing
        を参照してください。
      </p>
    </CardFrame>
  );
}
