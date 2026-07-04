"use client";

import { useCallback, useEffect, useState } from "react";
import { AppNav } from "@/components/AppNav";
import { OpsSyncStatusCard } from "@/components/ops/OpsSyncStatusCard";
import { OpsSkillFlagsCard } from "@/components/ops/OpsSkillFlagsCard";
import { OpsDensityHeatmap } from "@/components/ops/OpsDensityHeatmap";
import { OpsAskFrequencyCard } from "@/components/ops/OpsAskFrequencyCard";
import { OpsChangeLogCard } from "@/components/ops/OpsChangeLogCard";
import { OpsFinOpsCard } from "@/components/ops/OpsFinOpsCard";
import type {
  AskFrequencyReport,
  ChangeLogEntry,
  DensityReport,
  FinOpsReport,
  SkillFlagGroup,
  SyncStatus,
} from "@/lib/ops/types";

/**
 * POC15: /ops — Discovery を運用する人のための、状態と俯瞰の画面。
 *
 * 3 要素:
 *   1. データ鮮度（sync_log + snapshot 件数）
 *   2. 稼働 Skill 状態（ES Agent / Connect Agent）
 *   3. 密度ヒートマップ（density-map Skill）
 *
 * 補助: Ask AI 需要サマリ（DevOps ループの Skill 化候補可視化）
 */
export default function OpsPage() {
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [skillGroups, setSkillGroups] = useState<SkillFlagGroup[]>([]);
  const [density, setDensity] = useState<DensityReport | null>(null);
  const [askFrequency, setAskFrequency] = useState<AskFrequencyReport | null>(
    null,
  );
  const [changeLog, setChangeLog] = useState<{
    entries: ChangeLogEntry[];
    warning?: string | null;
  }>({ entries: [] });
  const [finops, setFinops] = useState<FinOpsReport | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);

    // 各カードは取得完了次第すぐ描画（最遅 API 待ちで全体が空白のままにならない）
    const tasks = [
      fetch("/api/ops-sync-status")
        .then((r) => r.json())
        .then((v) => setSyncStatus(v as SyncStatus))
        .catch(() => {}),
      fetch("/api/ops-skill-flags")
        .then((r) => r.json())
        .then((v) => setSkillGroups((v.groups ?? []) as SkillFlagGroup[]))
        .catch(() => {}),
      fetch("/api/ops-density?days=14&hotThreshold=10")
        .then((r) => r.json())
        .then((v) => setDensity(v as DensityReport))
        .catch(() => {}),
      fetch("/api/ask-frequency?windowMs=86400000")
        .then((r) => r.json())
        .then((v) => setAskFrequency(v as AskFrequencyReport))
        .catch(() => {}),
      fetch("/api/ops-change-log")
        .then((r) => r.json())
        .then((v) =>
          setChangeLog({
            entries: (v.entries ?? []) as ChangeLogEntry[],
            warning: v.warning ?? null,
          }),
        )
        .catch(() => {}),
      fetch("/api/ops-finops?days=7")
        .then((r) => r.json())
        .then((v) => setFinops(v as FinOpsReport))
        .catch(() => {}),
    ];

    await Promise.allSettled(tasks);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void (async () => {
      await refreshAll();
    })();

    // 5分おきに自動更新（運用者は開きっぱなしを想定）
    const interval = setInterval(
      () => {
        void refreshAll();
      },
      5 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, [refreshAll]);

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.95),_rgba(232,238,245,0.92)_35%,_rgba(221,229,238,0.9)_100%)] px-4 pb-10 pt-24 text-slate-950 sm:px-6 lg:px-8">
      <AppNav active="ops" />
      <div className="mx-auto max-w-6xl space-y-6">
        <section className="relative overflow-hidden rounded-[40px] border border-white/65 bg-[linear-gradient(135deg,rgba(255,255,255,0.92),rgba(240,244,250,0.86))] p-6 shadow-[0_28px_100px_rgba(15,23,42,0.10)] sm:p-8">
          <div className="absolute right-[-80px] top-[-80px] h-56 w-56 rounded-full bg-[radial-gradient(circle,_rgba(192,0,20,0.18),_rgba(192,0,20,0)_72%)]" />
          <div className="absolute bottom-[-110px] left-[-60px] h-64 w-64 rounded-full bg-[radial-gradient(circle,_rgba(14,165,233,0.18),_rgba(14,165,233,0)_72%)]" />

          <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                Ops Dashboard
              </p>
              <h1 className="mt-3 text-4xl font-semibold tracking-[-0.06em] text-slate-950 sm:text-5xl">
                🔧 Ops Dashboard
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">
                Discovery を運用する人のための、状態と俯瞰の画面
              </p>
            </div>

            <button
              onClick={() => void refreshAll()}
              disabled={refreshing}
              className="shrink-0 rounded-full border border-slate-200 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur transition hover:bg-white disabled:opacity-50"
            >
              {refreshing ? "更新中..." : "↻ 更新"}
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* 左カラム: 状態系 */}
          <div className="space-y-5">
            <OpsSyncStatusCard
              status={
                syncStatus ?? {
                  syncedAt: null,
                  status: "unknown",
                  eventCount: 0,
                  durationMs: null,
                }
              }
            />
            <OpsSkillFlagsCard groups={skillGroups} />
            <OpsChangeLogCard
              entries={changeLog.entries}
              warning={changeLog.warning}
            />
          </div>

          {/* 中央・右: 俯瞰系 */}
          <div className="space-y-5 lg:col-span-2">
            <OpsDensityHeatmap report={density} />
            <OpsFinOpsCard report={finops} />
            <OpsAskFrequencyCard report={askFrequency} />
          </div>
        </div>
      </div>
    </main>
  );
}
