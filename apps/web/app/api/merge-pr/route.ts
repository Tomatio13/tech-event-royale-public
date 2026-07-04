import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";

const ALLOWED_REPOS = [
  process.env.GITHUB_SKILLS_REPO,
  process.env.GITHUB_DEMO_REPO,
]
  .filter((value): value is string => Boolean(value?.trim()))
  .map((value) => value.toLowerCase());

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

export async function POST(request: NextRequest) {
  const authError = requireAdminApiToken(request);
  if (authError) return authError;

  const { prUrl } = await request.json();
  const token = process.env.GITHUB_PERSONAL_ACCESS_TOKEN ?? "";
  if (!token) {
    return NextResponse.json(
      { error: "missing GITHUB_PERSONAL_ACCESS_TOKEN" },
      { status: 500 },
    );
  }
  if (ALLOWED_REPOS.length === 0) {
    return NextResponse.json(
      { error: "repository allowlist is empty" },
      { status: 503 },
    );
  }

  const parsed = parseGitHubPrUrl(prUrl);
  if (!parsed) {
    return NextResponse.json({ error: "invalid prUrl" }, { status: 400 });
  }

  const { owner, repo, prNumber } = parsed;
  const fullRepo = `${owner}/${repo}`.toLowerCase();
  if (!ALLOWED_REPOS.includes(fullRepo)) {
    return NextResponse.json({ error: "repository not allowed" }, { status: 403 });
  }

  const pullResponse = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
      },
    },
  );
  if (!pullResponse.ok) {
    return NextResponse.json({ error: "PR fetch failed" }, { status: 502 });
  }

  const pr = await pullResponse.json();

  const mergeResponse = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/merge`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ merge_method: "squash" }),
    },
  );
  const mergeData = await mergeResponse.json();
  if (!mergeResponse.ok) {
    if (!mergeData.merged && pr.merged) {
      // already merged, treat as success
    } else {
      return NextResponse.json({ error: "merge failed", prUrl }, { status: 502 });
    }
  }

  return NextResponse.json({
    merged: true,
    prNumber,
    message: mergeData.message ?? "already merged",
  });
}
