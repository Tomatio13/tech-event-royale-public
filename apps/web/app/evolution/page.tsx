"use client";

import { useCallback, useEffect, useState } from "react";
import { AppNav } from "@/components/AppNav";
import type { SkillOwner } from "@/lib/skillOwners";

interface PendingRun {
  runId: string;
  skillName: string;
  skillContent: string;
  prUrl: string;
  prMessage?: string | null;
}

interface AcquiredSkill {
  name: string;
  description: string;
  usageCount: number;
  lastUsed: string;
  owner: SkillOwner;
}

type Status =
  | "idle"
  | "starting"
  | "task-planner"
  | "implementer"
  | "create-pr"
  | "suspended"
  | "resuming"
  | "failed"
  | "done";

function isGitHubPrUrl(value: string): boolean {
  return /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+\/?$/.test(value);
}

export default function EvolutionPage() {
  const [request, setRequest] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [pending, setPending] = useState<PendingRun[]>([]);
  const [skills, setSkills] = useState<AcquiredSkill[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Skill ON/OFF 状態（POC7 Step6・O7）。skill名 → enabled。
  // poc-app の /skill-flags（インメモリ・恒久化なし）と同期。
  const [skillFlags, setSkillFlags] = useState<Record<string, boolean>>({});
  const [toggling, setToggling] = useState<string | null>(null);

  const refreshPending = useCallback(async () => {
    try {
      const response = await fetch("/api/pending-runs");
      const data = await response.json();
      setPending(data);
    } catch {
      // ignore polling failures in PoC UI
    }
  }, []);

  const refreshSkills = useCallback(async () => {
    try {
      const response = await fetch("/api/acquired-skills");
      const data = await response.json();
      setSkills(data.skills ?? []);
    } catch {
      // ignore polling failures in PoC UI
    }
  }, []);

  // Skill ON/OFF 状態を取得（poc-app /skill-flags から）
  const refreshSkillFlags = useCallback(async () => {
    try {
      const response = await fetch("/api/skill-flags");
      const data = await response.json();
      setSkillFlags(data.flags ?? {});
    } catch {
      // ignore
    }
  }, []);

  // 個別 Skill の ON/OFF を切り替え
  const handleToggleSkill = useCallback(
    async (skillName: string, enabled: boolean, owner: SkillOwner) => {
      setToggling(skillName);
      setError(null);
      setMessage(null);
      try {
        const response = await fetch("/api/skill-flags", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-token": adminToken,
          },
          body: JSON.stringify({ skillName, enabled, owner }),
        });
        const data = await response.json();
        if (!response.ok) {
          const detail = [
            data.error ?? "skill toggle failed",
            data.owner ? `owner=${data.owner}` : null,
            data.targetUrl ? `targetUrl=${data.targetUrl}` : null,
            Array.isArray(data.knownSkills)
              ? `knownSkills=${data.knownSkills.join(",")}`
              : null,
            data.resolvedSkillsRoot
              ? `resolvedSkillsRoot=${data.resolvedSkillsRoot}`
              : null,
            Array.isArray(data.attemptedTargets)
              ? `attemptedTargets=${data.attemptedTargets.join(",")}`
              : null,
          ]
            .filter(Boolean)
            .join("\n");
          throw new Error(detail);
        }
        setSkillFlags((prev) => ({
          ...prev,
          [skillName]: enabled,
          ...(data.flags ?? {}),
        }));
        setMessage(
          data.message ??
            `Skill「${skillName}」を${enabled ? "ON" : "OFF"}にしました。`,
        );
      } catch (toggleError) {
        setError(
          toggleError instanceof Error
            ? toggleError.message
            : String(toggleError),
        );
      } finally {
        setToggling(null);
      }
    },
    [adminToken],
  );

  useEffect(() => {
    void (async () => {
      await refreshPending();
      await refreshSkills();
      await refreshSkillFlags();
    })();

    const intervalId = setInterval(() => {
      void refreshPending();
      if (["task-planner", "implementer", "create-pr"].includes(status)) {
        void refreshSkills();
      }
    }, 5000);

    return () => clearInterval(intervalId);
  }, [refreshPending, refreshSkills, refreshSkillFlags, status]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!request.trim()) return;

    setStatus("starting");
    setError(null);
    setMessage(null);
    setBusy(true);

    try {
      const response = await fetch("/api/workflow/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify({ request }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "failed");
      }

      const runId = data.runId as string;
      setRequest("");
      setStatus("task-planner");

      let pollCount = 0;
      const pollId = setInterval(async () => {
        pollCount += 1;
        try {
          const runResponse = await fetch(`/api/workflow/run/${runId}`);
          const runData = await runResponse.json();
          const snapshot = runData.snapshot ?? runData.run ?? runData;
          const stepStatus = snapshot.status ?? runData.status;
          const context = snapshot.context ?? snapshot.steps ?? {};

          const stepKeys = Object.keys(context);
          if (stepKeys.includes("create-skill-pr")) {
            setStatus("create-pr");
          } else if (stepKeys.includes("implementer")) {
            setStatus("implementer");
          } else {
            setStatus("task-planner");
          }

          const isDone =
            stepStatus === "suspended" ||
            stepStatus === "success" ||
            stepStatus === "failed" ||
            pollCount > 24;

          if (isDone) {
            clearInterval(pollId);
            await refreshPending();
            setBusy(false);
            if (stepStatus === "failed") {
              setError(
                snapshot.error?.message ??
                  "Skill workflow が失敗しました。",
              );
              setStatus("failed");
            } else {
              setMessage(snapshot.result?.message ?? null);
              setStatus(
                stepStatus === "suspended"
                  ? "suspended"
                  : stepStatus === "success"
                    ? "done"
                    : "idle",
              );
            }
          }
        } catch {
          if (pollCount > 24) {
            clearInterval(pollId);
            setBusy(false);
            setStatus("idle");
          }
        }
      }, 5000);
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : String(submitError),
      );
      setStatus("idle");
      setBusy(false);
    }
  };

  const handleApprove = async (run: PendingRun) => {
    setBusy(true);
    setStatus("resuming");
    setError(null);
    setMessage(null);

    try {
      if (isGitHubPrUrl(run.prUrl)) {
        const mergeResponse = await fetch("/api/merge-pr", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-token": adminToken,
          },
          body: JSON.stringify({ prUrl: run.prUrl }),
        });
        const mergeData = await mergeResponse.json();
        if (!mergeResponse.ok) {
          throw new Error(mergeData.error ?? "merge failed");
        }
      }

      const resumeResponse = await fetch("/api/workflow/resume", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify({ runId: run.runId }),
      });
      if (!resumeResponse.ok) {
        throw new Error("resume failed");
      }

      await refreshPending();
      await refreshSkills();
      setStatus("done");
      setMessage(`✅ Skill「${run.skillName}」の取り込みを再開しました。`);
    } catch (approveError) {
      setError(
        approveError instanceof Error
          ? approveError.message
          : String(approveError),
      );
    } finally {
      setBusy(false);
    }
  };

  const progressSteps = [
    {
      key: "task-planner",
      label: "タスク化（要望 → スキル名決定）",
      done: ["implementer", "create-pr", "suspended", "done"].includes(status),
    },
    {
      key: "implementer",
      label: "SKILL.md 生成（AI が手順を記述）",
      done: ["create-pr", "suspended", "done"].includes(status),
    },
    {
      key: "create-pr",
      label: "GitHub PR 作成",
      done: ["suspended", "done"].includes(status),
    },
  ];

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.95),_rgba(232,238,245,0.92)_35%,_rgba(221,229,238,0.9)_100%)] px-4 pb-10 pt-24 text-slate-950 sm:px-6 lg:px-8">
      <AppNav active="evolution" />

      <div className="mx-auto max-w-5xl space-y-6">
        <section className="relative overflow-hidden rounded-[40px] border border-white/65 bg-[linear-gradient(135deg,rgba(255,255,255,0.92),rgba(240,244,250,0.86))] p-6 shadow-[0_28px_100px_rgba(15,23,42,0.10)] sm:p-8">
          <div className="absolute right-[-80px] top-[-80px] h-56 w-56 rounded-full bg-[radial-gradient(circle,_rgba(192,0,20,0.18),_rgba(192,0,20,0)_72%)]" />
          <div className="absolute bottom-[-110px] left-[-60px] h-64 w-64 rounded-full bg-[radial-gradient(circle,_rgba(14,165,233,0.18),_rgba(14,165,233,0)_72%)]" />

          <div className="relative space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
              Agent Evolution
            </p>
            <h1 className="text-4xl font-semibold tracking-[-0.06em] text-slate-950 sm:text-5xl">
              Agent 進化ダッシュボード
            </h1>
            <p className="max-w-3xl text-sm leading-7 text-slate-600 sm:text-base">
              要望から SKILL.md を生成し、承認後に Agent の能力として取り込む
              PoC 画面です。
            </p>
          </div>
        </section>

        <section className="rounded-[32px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur sm:p-6">
          <div className="mb-5 border-b border-slate-200/80 pb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
              New Capability
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-950">
              新しい能力の要望
            </h2>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="password"
              value={adminToken}
              onChange={(event) => setAdminToken(event.target.value)}
              placeholder="管理トークン（マージ承認時に使用）"
              autoComplete="current-password"
              className="w-full rounded-2xl border border-slate-200 bg-white/70 px-4 py-3 text-sm text-slate-950 outline-none transition focus:border-[#c00014]"
            />
            <input
              type="text"
              value={request}
              onChange={(event) => setRequest(event.target.value)}
              placeholder="例: connpass の過去イベント履歴を時系列分析したい"
              disabled={busy}
              className="w-full rounded-2xl border border-slate-200 bg-white/70 px-4 py-3 text-sm text-slate-950 outline-none transition focus:border-[#c00014]"
            />
            <button
              type="submit"
              disabled={busy || !request.trim() || !adminToken.trim()}
              className="rounded-full bg-[#c00014] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#a30010] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "処理中..." : "要望を送信"}
            </button>
          </form>

          {[
            "starting",
            "task-planner",
            "implementer",
            "create-pr",
          ].includes(status) && (
            <div className="mt-5 space-y-2 rounded-[20px] border border-white/70 bg-[linear-gradient(135deg,rgba(255,255,255,0.9),rgba(240,244,250,0.8))] p-4 text-sm shadow-[0_16px_40px_rgba(15,23,42,0.06)]">
              <div className="font-semibold text-slate-700">処理中</div>
              {progressSteps.map((step) => (
                <div key={step.key} className="flex items-center gap-2">
                  <span>
                    {step.done ? "✅" : status === step.key ? "🔄" : "⏳"}
                  </span>
                  <span
                    className={
                      status === step.key
                        ? "font-semibold text-slate-900"
                        : "text-slate-500"
                    }
                  >
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {error && (
          <section className="rounded-[24px] border border-red-200 bg-red-50/80 p-4 text-sm text-red-700 backdrop-blur">
            {error}
          </section>
        )}

        {message && (
          <section className="rounded-[24px] border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-800 backdrop-blur">
            {message}
          </section>
        )}

        <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[32px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur sm:p-6">
            <div className="mb-5 border-b border-slate-200/80 pb-4">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                Pending Approval
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-950">
                承認待ち ({pending.length})
              </h2>
            </div>
            <div className="space-y-4">
              {pending.length === 0 && (
                <p className="text-sm text-slate-500">
                  承認待ちはありません。
                </p>
              )}
              {pending.map((run) => (
                (() => {
                  const hasPr = isGitHubPrUrl(run.prUrl);
                  return (
                <article
                  key={run.runId}
                  className="rounded-[20px] border border-slate-200 bg-white/70 p-4"
                >
                  <h3 className="font-semibold text-slate-950">
                    🆕 {run.skillName}
                  </h3>
                  {run.prMessage && (
                    <p className="mt-2 text-sm leading-6 text-amber-700">
                      {run.prMessage}
                    </p>
                  )}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-slate-500">
                      SKILL.md をプレビュー
                    </summary>
                    <pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-950 px-4 py-3 text-xs text-white">
                      {run.skillContent}
                    </pre>
                  </details>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    {hasPr ? (
                      <a
                        href={run.prUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-[#c00014] underline-offset-2 hover:underline"
                      >
                        PR を見る
                      </a>
                    ) : (
                      <span className="text-sm font-medium text-slate-500">
                        PR 未作成
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleApprove(run)}
                      disabled={busy}
                      className="rounded-full border border-[#c00014] px-4 py-2 text-sm font-semibold text-[#c00014] transition hover:bg-[#c00014] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {hasPr ? "マージして承認" : "そのまま承認"}
                    </button>
                  </div>
                </article>
                  );
                })()
              ))}
            </div>
          </div>

          <div className="rounded-[32px] border border-white/70 bg-slate-950 p-5 text-white shadow-[0_24px_70px_rgba(15,23,42,0.16)] backdrop-blur sm:p-6">
            <div className="mb-5 border-b border-white/10 pb-4">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/50">
                Acquired Skills
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                獲得済みスキル ({skills.length})
              </h2>
            </div>
            <div className="space-y-3">
              {skills.length === 0 && (
                <p className="text-sm text-white/70">
                  まだありません。承認後に追加されます。
                </p>
              )}
              {skills.map((skill) => {
                const enabled = skillFlags[skill.name] ?? true;
                const isToggling = toggling === skill.name;
                return (
                  <article
                    key={skill.name}
                    className="rounded-2xl border border-white/10 bg-white/5 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-sm font-semibold">
                          {skill.name}
                        </div>
                        {skill.description && (
                          <p className="mt-2 max-h-[4.5rem] overflow-hidden text-sm leading-6 text-white/75">
                            {skill.description}
                          </p>
                        )}
                        <div className="mt-3 flex items-center gap-3 text-xs text-white/55">
                          <span>usage: {skill.usageCount}</span>
                          {skill.lastUsed && <span>last: {skill.lastUsed}</span>}
                        </div>
                      </div>
                      {/* ON/OFF トグル（POC7 Step6・O7） */}
                      <label className="flex shrink-0 cursor-pointer flex-col items-center gap-1">
                        <span className="text-[10px] uppercase tracking-wider text-white/55">
                          {enabled ? "ON" : "OFF"}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          disabled={isToggling}
                          onClick={() =>
                            handleToggleSkill(skill.name, !enabled, skill.owner)
                          }
                          className={`relative h-6 w-11 rounded-full transition disabled:opacity-50 ${
                            enabled ? "bg-[#c00014]" : "bg-white/20"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                              enabled ? "left-[22px]" : "left-0.5"
                            }`}
                          />
                        </button>
                      </label>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
