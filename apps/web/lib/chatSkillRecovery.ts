export type ActiveOptionalSkillDefinition = {
  name: string;
  mcpServers: string[];
};

export type OptionalSkillRecoveryEnvelope = {
  delegatedTo?: string;
  skills?: string[];
  status?: string;
  dataFetchAttempted?: boolean;
  toolCallsCount?: number;
  failureReason?: string;
  ui?: string;
};

export type OptionalSkillRecoveryPlannerResult = {
  text: string | null;
  executedSkills: string[];
  envelope: OptionalSkillRecoveryEnvelope | null;
};

export type OptionalSkillRecoveryAgentResult = {
  rawText: string | null;
  text: string | null;
  executedSkills: string[];
  usage?: unknown;
  model?: string | null;
  httpStatus?: number | null;
  httpStatusText?: string | null;
  responseKeys?: string[];
  outputItemCount?: number | null;
  errorBodyPreview?: string | null;
  hasAuthorization?: boolean;
};

const TRANSIT_QUERY_PATTERNS = [
  /終電/,
  /経路/,
  /乗換/,
  /移動/,
  /行け/,
  /間に合/,
  /徒歩/,
  /電車/,
  /駅/,
  /帰れ/,
  /はしご/,
  /到着/,
  /出発/,
] as const;

const SOFT_REFUSAL_PATTERNS = [
  /対応しておりません/,
  /算出には対応しておりません/,
  /ご確認ください/,
  /乗換案内サービス/,
  /具体的な.*時刻/,
  /詳細な.*時刻/,
] as const;

function hasTransitIntent(
  userPrompt: string,
  activeOptionalSkills: ActiveOptionalSkillDefinition[],
): boolean {
  if (!userPrompt.trim()) return false;
  const hasTransitSkill = activeOptionalSkills.some((skill) =>
    skill.mcpServers.includes("transit"),
  );
  if (!hasTransitSkill) return false;
  return TRANSIT_QUERY_PATTERNS.some((pattern) => pattern.test(userPrompt));
}

export function shouldRetryWithOptionalSkillEnforcement(
  plannerResult: OptionalSkillRecoveryPlannerResult,
  usedSkills: string[],
  activeOptionalSkills: ActiveOptionalSkillDefinition[],
  failurePatterns: readonly RegExp[],
  userPrompt = "",
): boolean {
  if (plannerResult.envelope?.delegatedTo !== "es") return false;
  if (usedSkills.length > 0 || plannerResult.executedSkills.length > 0) return false;
  const text = plannerResult.text ?? "";
  if (!text.trim()) return false;
  const matchesExplicitFailure = failurePatterns.some((pattern) => pattern.test(text));
  const matchesSoftRefusal =
    hasTransitIntent(userPrompt, activeOptionalSkills) &&
    SOFT_REFUSAL_PATTERNS.some((pattern) => pattern.test(text));
  if (!matchesExplicitFailure && !matchesSoftRefusal) return false;
  return activeOptionalSkills.length > 0;
}

export function buildOptionalSkillRetryInstructions(
  activeOptionalSkills: ActiveOptionalSkillDefinition[],
): string | null {
  if (activeOptionalSkills.length === 0) return null;

  const lines = activeOptionalSkills.map(
    (skill) => `- ${skill.name}: ${skill.mcpServers.join(", ")}`,
  );

  return [
    "## 追加実行指示",
    "次の optional Skill は現在有効です。",
    ...lines,
    "- optional MCP が必要な要求では、必ず skill_search と skill_read を先に行ってください。",
    "- その後、SKILL.md に書かれた Tool または script を少なくとも1回は実行してください。",
    "- Skill 確認前や Tool 実行前に『利用できない』『未連携』と結論してはなりません。",
  ].join("\n");
}

export function buildDirectOptionalSkillExecutionInstructions(
  activeOptionalSkills: ActiveOptionalSkillDefinition[],
): string | null {
  if (activeOptionalSkills.length === 0) return null;

  const lines = activeOptionalSkills.map(
    (skill) => `- ${skill.name}: ${skill.mcpServers.join(", ")}`,
  );

  return [
    "## 追加実行指示",
    "次の optional Skill は現在有効です。",
    ...lines,
    "- この要求が optional MCP を必要とするなら、必ず skill_search を行ってください。",
    "- 次に該当 Skill の SKILL.md を読み、記載された Tool または script を実行してください。",
    "- Tool または script の実行前に『利用できない』『未連携』『無効』と断定してはなりません。",
    "- 該当 Skill が見つからない、または Tool 実行が実際に失敗した場合だけ、その事実を明示して回答してください。",
  ].join("\n");
}

export async function recoverOptionalSkillAnswer<
  TPlannerResult extends OptionalSkillRecoveryPlannerResult,
  TAgentResult extends OptionalSkillRecoveryAgentResult,
>({
  plannerResult,
  usedSkills,
  activeOptionalSkills,
  failurePatterns,
  userPrompt,
  sanitizeSkillNames,
  retryPlannerWithInstructions,
  callEsAgentWithInstructions,
  mergeEsAgentResult,
}: {
  plannerResult: TPlannerResult;
  usedSkills: string[];
  activeOptionalSkills: ActiveOptionalSkillDefinition[];
  failurePatterns: readonly RegExp[];
  userPrompt?: string;
  sanitizeSkillNames: (values: unknown) => string[];
  retryPlannerWithInstructions: (instructions: string) => Promise<TPlannerResult>;
  callEsAgentWithInstructions: (instructions: string) => Promise<TAgentResult>;
  mergeEsAgentResult: (args: {
    previousPlannerResult: TPlannerResult;
    esResult: TAgentResult;
    directSkills: string[];
  }) => TPlannerResult;
}): Promise<{
  plannerResult: TPlannerResult;
  usedSkills: string[];
  plannerRetried: boolean;
  esAgentCalled: boolean;
}> {
  let nextPlannerResult = plannerResult;
  let nextUsedSkills = usedSkills;
  let plannerRetried = false;
  let esAgentCalled = false;

  if (
    shouldRetryWithOptionalSkillEnforcement(
      nextPlannerResult,
      nextUsedSkills,
      activeOptionalSkills,
      failurePatterns,
      userPrompt,
    )
  ) {
    const retryInstructions = buildOptionalSkillRetryInstructions(activeOptionalSkills);
    if (retryInstructions) {
      nextPlannerResult = await retryPlannerWithInstructions(retryInstructions);
      nextUsedSkills = sanitizeSkillNames(
        nextPlannerResult.envelope?.skills?.length
          ? nextPlannerResult.envelope.skills
          : nextPlannerResult.executedSkills,
      );
      plannerRetried = true;
    }
  }

  if (
    shouldRetryWithOptionalSkillEnforcement(
      nextPlannerResult,
      nextUsedSkills,
      activeOptionalSkills,
      failurePatterns,
      userPrompt,
    )
  ) {
    const directInstructions =
      buildDirectOptionalSkillExecutionInstructions(activeOptionalSkills);
    if (directInstructions) {
      const esResult = await callEsAgentWithInstructions(directInstructions);
      const directSkills = sanitizeSkillNames(esResult.executedSkills);
      esAgentCalled = true;
      if (esResult.text?.trim() && directSkills.length > 0) {
        nextPlannerResult = mergeEsAgentResult({
          previousPlannerResult: nextPlannerResult,
          esResult,
          directSkills,
        });
        nextUsedSkills = directSkills;
      }
    }
  }

  return {
    plannerResult: nextPlannerResult,
    usedSkills: nextUsedSkills,
    plannerRetried,
    esAgentCalled,
  };
}
