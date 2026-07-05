import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { resolveSkillOwner, type SkillOwner } from "@/lib/skillOwners";

const SKILLS_REPO =
  process.env.SKILLS_ROOT ??
  process.env.SKILLS_REPO ??
  (fs.existsSync("/app/skills-repo")
    ? "/app/skills-repo"
    : path.resolve(process.cwd(), "apps/planner/skills-repo"));
const SKILLS_DIR = path.join(SKILLS_REPO, "skills");
const GITHUB_SKILLS_REPO =
  process.env.GITHUB_SKILLS_REPO ?? process.env.GITHUB_DEMO_REPO ?? "";
const GITHUB_SKILLS_REF = process.env.GITHUB_SKILLS_REF ?? "main";
const GITHUB_TOKEN = process.env.GITHUB_PERSONAL_ACCESS_TOKEN ?? "";

interface AcquiredSkill {
  name: string;
  description: string;
  usageCount: number;
  lastUsed: string;
  owner: SkillOwner;
}

function extractFrontmatterValue(frontmatter: string, key: string): string {
  const scalarMatch = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
  const scalarValue = scalarMatch?.[1]?.trim() ?? "";
  if (
    scalarValue &&
    scalarValue !== ">-" &&
    scalarValue !== "|" &&
    scalarValue !== ">"
  ) {
    return scalarValue;
  }

  const lines = frontmatter.split("\n");
  const startIndex = lines.findIndex((line) =>
    line.trimStart().startsWith(`${key}:`),
  );
  if (startIndex < 0) return "";

  const blockLines: string[] = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith("  ")) break;
    blockLines.push(line.slice(2));
  }

  return blockLines.join(" ").replace(/\s+/g, " ").trim();
}

function extractMetadataValue(frontmatter: string, key: string): string {
  const metadataBlock = frontmatter.match(/^metadata:\n((?:  .*\n?)*)/m)?.[1] ?? "";
  const match = metadataBlock.match(new RegExp(`^  ${key}:\\s*(.+)$`, "m"));
  return match?.[1]?.trim() ?? "";
}

function loadUsageLog(): Record<string, { count: number; lastUsed: string }> {
  let usageLog: Record<string, { count: number; lastUsed: string }> = {};
  try {
    usageLog = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "skill-usage.json"), "utf-8"),
    );
  } catch {
    // no local usage log yet
  }

  return usageLog;
}

function skillFromMarkdown(
  dirName: string,
  content: string,
  usageLog: Record<string, { count: number; lastUsed: string }>,
): AcquiredSkill {
  const frontmatter = content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const name = extractFrontmatterValue(frontmatter, "name") || dirName;
  const description = extractFrontmatterValue(frontmatter, "description");
  const targetAgent = extractMetadataValue(frontmatter, "target_agent");
  const usage = usageLog[name] ?? { count: 0, lastUsed: "" };

  return {
    name,
    description,
    usageCount: usage.count,
    lastUsed: usage.lastUsed,
    owner: resolveSkillOwner(targetAgent),
  };
}

function loadLocalSkills(
  usageLog: Record<string, { count: number; lastUsed: string }>,
): AcquiredSkill[] {
  const skills: AcquiredSkill[] = [];

  try {
    if (fs.existsSync(SKILLS_DIR)) {
      for (const dir of fs.readdirSync(SKILLS_DIR, { withFileTypes: true })) {
        if (!dir.isDirectory()) continue;

        const skillFile = path.join(SKILLS_DIR, dir.name, "SKILL.md");
        if (!fs.existsSync(skillFile)) continue;

        const content = fs.readFileSync(skillFile, "utf-8");
        skills.push(skillFromMarkdown(dir.name, content, usageLog));
      }
    }
  } catch {
    // return empty list on scan failure
  }

  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchGitHubJson<T>(url: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "tech-event-royale",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  }

  const response = await fetch(url, {
    cache: "no-store",
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`GitHub API failed: ${response.status}`);
  }

  return (await response.json()) as T;
}

async function loadGitHubSkills(
  usageLog: Record<string, { count: number; lastUsed: string }>,
): Promise<AcquiredSkill[] | null> {
  if (!/^[^/]+\/[^/]+$/.test(GITHUB_SKILLS_REPO)) return null;

  type ContentsEntry = {
    name: string;
    path: string;
    type: "file" | "dir" | string;
  };
  type FileEntry = {
    content?: string;
    encoding?: string;
  };

  try {
    const apiBase = `https://api.github.com/repos/${GITHUB_SKILLS_REPO}/contents`;
    const entries = await fetchGitHubJson<ContentsEntry[]>(
      `${apiBase}/skills?ref=${encodeURIComponent(GITHUB_SKILLS_REF)}`,
    );

    const skillDirs = entries.filter((entry) => entry.type === "dir");
    const skills = await Promise.all(
      skillDirs.map(async (dir) => {
        const file = await fetchGitHubJson<FileEntry>(
          `${apiBase}/${dir.path}/SKILL.md?ref=${encodeURIComponent(GITHUB_SKILLS_REF)}`,
        );
        if (file.encoding !== "base64" || !file.content) return null;

        const content = Buffer.from(file.content, "base64").toString("utf-8");
        return skillFromMarkdown(dir.name, content, usageLog);
      }),
    );

    return skills
      .filter((skill): skill is AcquiredSkill => Boolean(skill))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    console.error("[api/acquired-skills] GitHub sync failed", {
      repo: GITHUB_SKILLS_REPO,
      ref: GITHUB_SKILLS_REF,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export async function GET() {
  const usageLog = loadUsageLog();
  const localSkills = loadLocalSkills(usageLog);
  const githubSkills = await loadGitHubSkills(usageLog);
  const skills = localSkills.length > 0 ? localSkills : (githubSkills ?? []);

  return NextResponse.json({
    skills,
    count: skills.length,
    source: localSkills.length > 0 ? "local" : githubSkills ? "github" : "local",
    githubRepo: localSkills.length > 0 ? null : githubSkills ? GITHUB_SKILLS_REPO : null,
    githubRef: localSkills.length > 0 ? null : githubSkills ? GITHUB_SKILLS_REF : null,
  });
}
