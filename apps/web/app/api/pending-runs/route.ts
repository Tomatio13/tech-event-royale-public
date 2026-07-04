import { NextResponse } from "next/server";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

const PLANNER_URL = process.env.PLANNER_URL ?? "http://localhost:4111";
const GITHUB_TOKEN = process.env.GITHUB_PERSONAL_ACCESS_TOKEN ?? "";
const WORKFLOW_RUN_PATHS = [
  "/api/workflows/skill-workflow/runs",
  "/workflows/skill-workflow/runs",
] as const;

function parseGitHubPrUrl(prUrl: string): {
  owner: string;
  repo: string;
  prNumber: string;
} | null {
  const match = prUrl.match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/,
  );
  if (!match) return null;

  return {
    owner: match[1],
    repo: match[2],
    prNumber: match[3],
  };
}

function normalizePendingPrData(input: {
  prUrl?: string;
  prMessage?: string | null;
}): { prUrl: string; prMessage: string | null } {
  const prUrl = input.prUrl ?? "";
  if (parseGitHubPrUrl(prUrl)) {
    return { prUrl, prMessage: input.prMessage ?? null };
  }
  if (input.prMessage) {
    return { prUrl: "", prMessage: input.prMessage };
  }
  if (prUrl) {
    return { prUrl: "", prMessage: prUrl };
  }
  return { prUrl: "", prMessage: null };
}

interface WorkflowRun {
  runId: string;
  createdAt?: string;
  snapshot?: {
    status?: string;
    context?: {
      "create-skill-pr"?: {
        suspendPayload?: {
          skillName?: string;
          prUrl?: string;
          prMessage?: string;
        };
      };
      implementer?: {
        output?: {
          skillContent?: string;
        };
      };
    };
  };
}

async function isPrMerged(prUrl: string): Promise<boolean> {
  const parsed = parseGitHubPrUrl(prUrl);
  if (!parsed || !GITHUB_TOKEN) return false;

  const { owner, repo, prNumber } = parsed;

  try {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`,
      {
        headers: {
          Authorization: `Bearer ${GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
        },
        cache: "no-store",
      },
    );
    if (!response.ok) return false;

    const pr = await response.json();
    return pr.merged === true || pr.state === "closed";
  } catch {
    return false;
  }
}

export async function GET() {
  const headers = await buildServiceAuthHeaders(PLANNER_URL);
  let response: Response | null = null;
  let runsUrl = "";
  let lastErrorBody = "";

  try {
    for (const path of WORKFLOW_RUN_PATHS) {
      runsUrl = `${PLANNER_URL}${path}`;
      response = await fetch(runsUrl, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok || response.status !== 404) break;
      lastErrorBody = await response.text().catch(() => "");
    }
  } catch (error) {
    console.error("[api/pending-runs] planner fetch threw", {
      url: runsUrl,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json([], {
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!response?.ok) {
    console.error("[api/pending-runs] planner fetch failed", {
      url: runsUrl,
      status: response?.status,
      statusText: response?.statusText,
      body: lastErrorBody || (await response?.text().catch(() => "")),
    });
    return NextResponse.json([], {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const data = await response.json();
  const runs: WorkflowRun[] = data.runs ?? [];

  const suspended = runs
    .filter((run) => run.snapshot?.status === "suspended")
    .map((run) => {
      const step = run.snapshot?.context?.["create-skill-pr"];
      const suspendPayload = step?.suspendPayload ?? {};
      const pendingPr = normalizePendingPrData({
        prUrl: suspendPayload.prUrl,
        prMessage: suspendPayload.prMessage,
      });

      return {
        runId: run.runId,
        status: run.snapshot?.status,
        createdAt: run.createdAt,
        skillName: suspendPayload.skillName ?? "",
        skillContent:
          run.snapshot?.context?.implementer?.output?.skillContent ?? "",
        prUrl: pendingPr.prUrl,
        prMessage: pendingPr.prMessage,
      };
    });

  const pending: typeof suspended = [];
  for (const run of suspended) {
    if (!run.prUrl) {
      pending.push(run);
      continue;
    }

    const merged = await isPrMerged(run.prUrl);
    if (!merged) {
      pending.push(run);
    }
  }

  return NextResponse.json(pending, {
    headers: { "Cache-Control": "no-store" },
  });
}
