import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import fs from "node:fs";
import { resolve } from "path";

/**
 * POC15: /ops 画面の密度ヒートマップ用エンドポイント。
 *
 * density-map Skill の density.py を直接実行し、JSON を返す。
 * Connect Agent 経由ではなく直接叩く設計で、これは意図的:
 *   - ES 死でも connpass 直叩きで密度が出る（POC15 §10.1の堅牢性）
 *   - /ops は運用者向けで、チャット往復より単発レスポンスが適している
 *
 * クエリパラメータ:
 *   days           : 集計日数（既定 14）
 *   hotThreshold   : 過密判定閾値（既定 10）
 *   source         : connpass | es（既定 connpass）
 */
const SKILLS_ROOT =
  process.env.SKILLS_ROOT ??
  process.env.SKILLS_REPO ??
  (fs.existsSync("/app/skills-repo")
    ? "/app/skills-repo"
    : resolve(process.cwd(), "apps/planner/skills-repo"));
const DENSITY_SCRIPT = resolve(SKILLS_ROOT, "skills/density-map/scripts/density.py");

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const days = url.searchParams.get("days") ?? "14";
  const hotThreshold = url.searchParams.get("hotThreshold") ?? "10";
  const parsedHotThreshold = Number(hotThreshold);
  const fallbackHotThreshold = Number.isFinite(parsedHotThreshold)
    ? parsedHotThreshold
    : 10;
  // POC15 §10.1: ES 優先・connpass は fallback。POC15A の方針（discovery 同様）と統一。
  // 明示的に source=connpass を指定された場合のみ connpass 直叩き。
  const explicitSource = url.searchParams.get("source");
  const wantConnpass = explicitSource === "connpass";

  // ES から取得を試みる（既定）。失敗・空なら connpass へ。
  const trySources: Array<"es" | "connpass"> = wantConnpass
    ? ["connpass", "es"]
    : ["es", "connpass"];

  let lastError: string | null = null;

  for (const source of trySources) {
    if (source === "connpass" && !process.env.CONNPASS_API_KEY) {
      lastError = "CONNPASS_API_KEY が未設定です。";
      continue;
    }
    try {
      const output = await runPython([
        DENSITY_SCRIPT,
        "--json",
        "--days",
        days,
        "--hot-threshold",
        hotThreshold,
        "--source",
        source,
      ]);
      const data = JSON.parse(output) as {
        // density.py は snake_case で返すので、ここで camelCase に正規化する
        period?: { start: string; end: string };
        hot_threshold?: number;
        total_events?: number;
        matrix?: Record<string, Record<string, number>>;
        hot_cells?: Array<{ date: string; prefecture: string; count: number }>;
        cold_cells?: Array<{ date: string; prefecture: string; count: number }>;
        reason?: string | null;
      };

      // snake_case → camelCase 正規化（コンポーネントの DensityReport 型に合わせる）
      const normalized = {
        period: data.period ?? { start: "", end: "" },
        hotThreshold: data.hot_threshold ?? fallbackHotThreshold,
        totalEvents: data.total_events ?? 0,
        matrix: data.matrix ?? {},
        hotCells: data.hot_cells ?? [],
        coldCells: data.cold_cells ?? [],
        reason: data.reason ?? null,
        source,
      };
      return NextResponse.json(normalized, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      // 次の source へ
    }
  }

  // 全 source 失敗。error を返すが、コンポーネントが graceful に扱えるよう
  // warning 形式に整える（matrix 等は含めない）。
  return NextResponse.json(
    {
      error: null,
      warning: `密度計算に失敗しました: ${lastError ?? "原因不明"}`,
      period: { start: "", end: "" },
      hotThreshold: fallbackHotThreshold,
      totalEvents: 0,
      matrix: {},
      hotCells: [],
      coldCells: [],
      reason: "computation_failed",
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

function runPython(args: string[]): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("python3", args, {
      env: {
        ...process.env,
        // density.py は ES_URL を読む。web 側は ES_NODE を使っているため橋渡しする。
        ES_URL: process.env.ES_URL ?? process.env.ES_NODE ?? "",
      },
      timeout: 120_000,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise(stdout);
      } else {
        reject(
          new Error(
            `density.py exited ${code}: ${stderr.slice(-400) || "(no stderr)"}`,
          ),
        );
      }
    });
  });
}
