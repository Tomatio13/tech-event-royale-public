import { NextRequest } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";
import type { SkillOwner } from "@/lib/skillOwners";

/**
 * /api/skill-flags — Skill ON/OFF 状態の取得・更新
 *
 * Next.js から各 Agent / ローカル実行の Skill フラグをまとめて扱う。
 *
 * GET  → 現在の ON/OFF 一覧を取得
 * POST → 個別 Skill の ON/OFF を切り替え（body: {skillName, enabled}）
 */
const INSIGHT_URL =
  process.env.ES_AGENT_URL ??
  process.env.INSIGHT_URL ??
  "http://localhost:4222";
const CONNECT_URL = process.env.CONNECT_URL ?? "http://localhost:4333";

async function fetchFlags(
  url: string,
): Promise<Record<string, boolean> | null> {
  try {
    const res = await fetch(`${url}/skill-flags`, {
      headers: await buildServiceAuthHeaders(url),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { flags?: Record<string, boolean> };
    return data.flags ?? null;
  } catch {
    return null;
  }
}

async function buildMergedFlags(): Promise<Record<string, boolean>> {
  const [insightFlags, connectFlags] = await Promise.all([
    fetchFlags(INSIGHT_URL),
    fetchFlags(CONNECT_URL),
  ]);
  return {
    ...(insightFlags ?? {}),
    ...(connectFlags ?? {}),
  };
}

async function postRemoteSkillFlag(
  url: string,
  body: { skillName: string; enabled: boolean },
): Promise<Response> {
  const headers = await buildServiceAuthHeaders(url, {
    "Content-Type": "application/json",
  });
  return fetch(`${url}/skill-flags`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function getRemoteUrlForOwner(owner: SkillOwner): string | null {
  if (owner === "es-agent") return INSIGHT_URL;
  if (owner === "connect-agent") return CONNECT_URL;
  return null;
}

export async function GET() {
  try {
    return Response.json({
      flags: await buildMergedFlags(),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const authError = requireAdminApiToken(req);
  if (authError) return authError;

  try {
    const body = (await req.json()) as {
      skillName?: string;
      enabled?: boolean;
      owner?: SkillOwner;
    };
    const { skillName, enabled, owner } = body;
    if (!skillName || typeof enabled !== "boolean") {
      return Response.json(
        { error: "skillName と enabled が必要です" },
        { status: 400 },
      );
    }

    const targetUrl = owner ? getRemoteUrlForOwner(owner) : null;
    if (targetUrl) {
      const res = await postRemoteSkillFlag(targetUrl, { skillName, enabled });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return Response.json(
          {
            ...data,
            owner,
            targetUrl,
          },
          { status: res.status },
        );
      }
      return Response.json({
        flags: await buildMergedFlags(),
        message: typeof data.message === "string" ? data.message : undefined,
      });
    }

    const insightRes = await postRemoteSkillFlag(INSIGHT_URL, {
      skillName,
      enabled,
    });
    if (insightRes.ok) {
      const data = (await insightRes.json()) as { message?: string };
      return Response.json({
        flags: await buildMergedFlags(),
        message: data.message,
      });
    }

    const insightData = await insightRes.json().catch(() => ({}));
    const connectRes = await postRemoteSkillFlag(CONNECT_URL, {
      skillName,
      enabled,
    });
    const connectData = await connectRes.json().catch(() => ({}));
    if (!connectRes.ok) {
      const fallbackError =
        typeof insightData.error === "string" ? insightData : connectData;
      const fallbackStatus =
        typeof insightData.error === "string" ? insightRes.status : connectRes.status;
      return Response.json(
        {
          ...fallbackError,
          attemptedTargets: [INSIGHT_URL, CONNECT_URL],
        },
        { status: fallbackStatus },
      );
    }
    return Response.json({
      flags: await buildMergedFlags(),
      message:
        typeof connectData.message === "string" ? connectData.message : undefined,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
