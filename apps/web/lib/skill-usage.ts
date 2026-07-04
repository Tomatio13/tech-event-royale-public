import fs from "node:fs";
import path from "node:path";

type SkillUsageEntry = {
  count: number;
  lastUsed: string;
};

type SkillUsageLog = Record<string, SkillUsageEntry>;

const SKILL_USAGE_PATH = path.join(process.cwd(), "skill-usage.json");

function readSkillUsageLog(): SkillUsageLog {
  try {
    return JSON.parse(fs.readFileSync(SKILL_USAGE_PATH, "utf-8")) as SkillUsageLog;
  } catch {
    return {};
  }
}

export async function recordSkillUsage(skillName: string): Promise<void> {
  if (!skillName.trim()) return;

  try {
    const current = readSkillUsageLog();
    const entry = current[skillName] ?? { count: 0, lastUsed: "" };
    current[skillName] = {
      count: entry.count + 1,
      lastUsed: new Date().toISOString(),
    };
    fs.writeFileSync(SKILL_USAGE_PATH, JSON.stringify(current, null, 2));
  } catch {
    // usage 記録失敗は Ask 応答を止めない
  }
}

