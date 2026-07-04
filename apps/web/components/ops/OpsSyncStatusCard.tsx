"use client";

import type { SyncStatus } from "@/lib/ops/types";

/**
 * POC15: /ops 要素1 — データ鮮度カード。
 * 最終同期時刻 / 件数 / 成功失敗 / 所要時間 を表示。
 */
function relativeTime(epoch: number | null): string {
  if (!epoch) return "未同期";
  const diff = Date.now() - epoch;
  if (diff < 60_000) return `${Math.max(1, Math.floor(diff / 1000))}秒前`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}時間前`;
  return `${Math.floor(diff / 86_400_000)}日前`;
}

function absoluteTime(epoch: number | null): string {
  if (!epoch) return "—";
  const d = new Date(epoch);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

export function OpsSyncStatusCard({ status }: { status: SyncStatus }) {
  const dot =
    status.status === "success"
      ? "bg-emerald-500"
      : status.status === "failure"
        ? "bg-red-500"
        : "bg-gray-400";

  return (
    <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-4 border-b border-slate-200/80 pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
          Sync Status
        </p>
        <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
          <span className="text-base">📡</span>
          データ鮮度
        </h3>
      </div>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">最終同期</span>
          <span className="font-semibold text-slate-900">
            {relativeTime(status.syncedAt)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">時刻</span>
          <span className="text-slate-600">{absoluteTime(status.syncedAt)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">件数</span>
          <span className="font-semibold text-slate-900">
            {status.eventCount.toLocaleString()} 件
          </span>
        </div>
        {status.durationMs != null && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">所要</span>
            <span className="text-slate-600">
              {(status.durationMs / 1000).toFixed(1)}s
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="text-slate-500">状態</span>
          <span className="flex items-center gap-2 font-semibold text-slate-900">
            <span className={`inline-block h-2 w-2 rounded-full ${dot}`} />
            {status.status === "success"
              ? "success"
              : status.status === "failure"
                ? "failure"
                : "unknown"}
          </span>
        </div>
        {status.error && (
          <p className="rounded-lg bg-red-50/80 px-3 py-2 text-xs text-red-600">
            {status.error}
          </p>
        )}
        {status.warning && (
          <p className="rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-700">
            {status.warning}
          </p>
        )}
      </div>
    </section>
  );
}
