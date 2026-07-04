"use client";

import type { ChangeLogEntry } from "@/lib/ops/types";

/**
 * POC15: /ops 補助要素 — Skill 配信履歴（change_log）。
 *
 * skill-workflow の finalize が書き込んだ配信履歴を表示。
 * 「いつ・どの要望で・どの Agent に・どの Skill を配信したか」の監査。
 * DevOps ループの閉鎖を画面で担保する。
 */
function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

export function OpsChangeLogCard({
  entries,
  warning,
}: {
  entries: ChangeLogEntry[];
  warning?: string | null;
}) {
  return (
    <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-4 border-b border-slate-200/80 pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
          Delivery Log
        </p>
        <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
          <span className="text-base">📜</span>
          Skill 配信履歴
        </h3>
      </div>

      {warning && entries.length === 0 ? (
        <p className="rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-700">
          {warning}
        </p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-slate-400">
          まだ配信履歴がありません。DevOps ループを回すとここに表示されます。
        </p>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li
              key={`${entry.change_id}-${entry.skill_name}`}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-slate-800">
                  {entry.skill_name}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    entry.target === "poc-connect"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {entry.target === "poc-connect" ? "Connect" : "ES Agent"}
                </span>
              </div>
              <p className="text-xs text-slate-600">{entry.summary}</p>
              <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                <span>トリガ: {entry.triggered_by_request}</span>
                <span>{formatTime(entry.merged_at)}</span>
              </div>
              {entry.pr_url && (
                <a
                  href={entry.pr_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block text-[10px] text-blue-500 hover:underline"
                >
                  PR を見る →
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
