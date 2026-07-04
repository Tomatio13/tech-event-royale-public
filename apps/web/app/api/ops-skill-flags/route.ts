import { NextResponse } from "next/server";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";
import type { SkillFlagGroup } from "@/lib/ops/types";

/**
 * POC15: /ops 画面の「稼働 Skill 状態」用エンドポイント。
 *
 * poc-app(ES Agent) と poc-connect(Connect Agent) の両方の /skill-flags を
 * 取得して統合返す。Connect 側の Skill が増えた（POC15 density-map）ことを
 * ここで示す。片方落ちてももう片方は返す（堅牢）。
 */
const ES_AGENT_URL =
  process.env.ES_AGENT_URL ??
  process.env.INSIGHT_URL ??
  "http://localhost:4222";
const CONNECT_URL = process.env.CONNECT_URL ?? "http://localhost:4333";

async function fetchFlags(
  url: string,
): Promise<Record<string, boolean> | null> {
  try {
    const headers = await buildServiceAuthHeaders(url);
    const res = await fetch(`${url}/skill-flags`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
      headers,
    });
    if (!res.ok) {
      console.error("[api/ops-skill-flags] fetch failed", {
        url,
        status: res.status,
        statusText: res.statusText,
        hasAuthorization: headers.has("Authorization"),
      });
      return null;
    }
    const data = (await res.json()) as { flags?: Record<string, boolean> };
    return data.flags ?? null;
  } catch (error) {
    console.error("[api/ops-skill-flags] fetch threw", {
      url,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export async function GET() {
  const [esFlags, connectFlags] = await Promise.all([
    fetchFlags(ES_AGENT_URL),
    fetchFlags(CONNECT_URL),
  ]);

  const groups: SkillFlagGroup[] = [];

  if (esFlags) {
    groups.push({
      agent: "es-agent",
      label: "ES Agent",
      status: "ok",
      skills: Object.entries(esFlags).map(([name, enabled]) => ({
        name,
        enabled,
      })),
    });
  } else {
    groups.push({
      agent: "es-agent",
      label: "ES Agent",
      status: "unavailable",
      skills: [],
    });
  }

  if (connectFlags) {
    groups.push({
      agent: "connect-agent",
      label: "Connect Agent",
      status: "ok",
      skills: Object.entries(connectFlags).map(([name, enabled]) => ({
        name,
        enabled,
      })),
    });
  } else {
    groups.push({
      agent: "connect-agent",
      label: "Connect Agent",
      status: "unavailable",
      skills: [],
    });
  }

  return NextResponse.json({ groups }, {
    headers: { "Cache-Control": "no-store" },
  });
}
