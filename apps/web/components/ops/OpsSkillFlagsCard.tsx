"use client";

import type { SkillFlagGroup } from "@/lib/ops/types";

/**
 * POC15: /ops 要素2 — 稼働 Skill 状態。
 * ES Agent / Connect Agent それぞれの Skill ON/OFF を表示。
 * Connect に density-map が載っていることで、Agent 進化の適用先が
 * 広がったことを示す。
 */
export function OpsSkillFlagsCard({ groups }: { groups: SkillFlagGroup[] }) {
  return (
    <section className="rounded-[28px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur">
      <div className="mb-4 border-b border-slate-200/80 pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
          Active Skills
        </p>
        <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-slate-950">
          <span className="text-base">🧩</span>
          稼働 Skill 状態
        </h3>
      </div>
      <div className="space-y-4">
        {groups.map((group) => (
          <div key={group.agent}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              {group.label}
            </p>
            {group.status === "unavailable" ? (
              <p className="text-xs text-slate-400">
                接続なし
              </p>
            ) : group.skills.length === 0 ? (
              <p className="text-xs text-slate-400">
                Skill なし
              </p>
            ) : (
              <ul className="space-y-1.5">
                {group.skills.map((skill) => (
                  <li
                    key={skill.name}
                    className="flex items-center justify-between rounded-lg bg-slate-100/70 px-3 py-2"
                  >
                    <span className="font-mono text-xs text-slate-700">
                      {skill.name}
                    </span>
                    <span
                      className={`inline-flex h-5 w-10 items-center rounded-full px-0.5 text-[10px] font-bold transition ${
                        skill.enabled
                          ? "justify-end bg-emerald-500 text-white"
                          : "justify-start bg-slate-300 text-slate-500"
                      }`}
                    >
                      {skill.enabled ? "ON" : "OFF"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
