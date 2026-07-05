export type SkillOwner = "es-agent" | "connect-agent" | "unknown";

export function resolveSkillOwner(targetAgent?: string): SkillOwner {
  if (targetAgent === "poc-app") return "es-agent";
  if (targetAgent === "poc-connect") return "connect-agent";
  return "unknown";
}
