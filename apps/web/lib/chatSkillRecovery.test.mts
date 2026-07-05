import test from "node:test";
import assert from "node:assert/strict";

import {
  buildDirectOptionalSkillExecutionInstructions,
  recoverOptionalSkillAnswer,
  type ActiveOptionalSkillDefinition,
  type OptionalSkillRecoveryAgentResult,
  type OptionalSkillRecoveryPlannerResult,
} from "./chatSkillRecovery.ts";
import { sanitizeSkillNames } from "./openuiSkillTrace.ts";

const FAILURE_PATTERNS = [
  /利用できません/,
  /有効化されていません/,
  /未連携/,
  /現在使えません/,
  /現在利用できません/,
  /機能が現在利用できません/,
  /回答を生成できませんでした/,
] as const;

test("event-transit-check: planner failure is recovered by direct es skill execution", async () => {
  const activeOptionalSkills: ActiveOptionalSkillDefinition[] = [
    { name: "event-transit-check", mcpServers: ["transit"] },
  ];

  const initialPlannerResult: OptionalSkillRecoveryPlannerResult = {
    text: [
      "RAG Architecture 東京 Enterprise Meetup",
      "開催会場から大船駅への終電について",
      "申し訳ありませんが、イベント会場から大船駅までの詳細な終電情報を提供するための鉄道運行データベース連携が現在有効化されていません。",
    ].join("\n"),
    executedSkills: [],
    envelope: {
      status: "error",
      delegatedTo: "es",
      dataFetchAttempted: true,
      toolCallsCount: 0,
      failureReason: "optional skill not executed",
      skills: [],
      ui: "root = Stack([notice])",
    },
  };

  let retryPlannerInstructions = "";
  let directEsInstructions = "";
  let plannerRetryCount = 0;
  let esCallCount = 0;

  const recovered = await recoverOptionalSkillAnswer({
    plannerResult: initialPlannerResult,
    usedSkills: [],
    activeOptionalSkills,
    failurePatterns: FAILURE_PATTERNS,
    userPrompt:
      "RAG Architecture 東京 Enterprise Meetup - このイベント会場から大船駅への終電を教えて",
    sanitizeSkillNames,
    retryPlannerWithInstructions: async (instructions) => {
      plannerRetryCount += 1;
      retryPlannerInstructions = instructions;
      return {
        ...initialPlannerResult,
        text: "Transit MCP が現在利用できません。",
      };
    },
    callEsAgentWithInstructions: async (instructions) => {
      esCallCount += 1;
      directEsInstructions = instructions;
      const esResult: OptionalSkillRecoveryAgentResult = {
        rawText: [
          "大手町プレイスホール&カンファレンスから大船駅への終電詳細",
          "00:15 発 - 01:07 着 (JR横須賀線・総武線快速)",
        ].join("\n"),
        text: [
          "大手町プレイスホール&カンファレンスから大船駅への終電詳細",
          "00:15 発 - 01:07 着 (JR横須賀線・総武線快速)",
        ].join("\n"),
        executedSkills: ["event-transit-check"],
        outputItemCount: 3,
      };
      return esResult;
    },
    mergeEsAgentResult: ({ previousPlannerResult, esResult, directSkills }) => ({
      ...previousPlannerResult,
      text: esResult.text,
      executedSkills: esResult.executedSkills,
      envelope: {
        status: "ok",
        delegatedTo: "es",
        dataFetchAttempted: true,
        toolCallsCount: esResult.outputItemCount ?? 0,
        failureReason: "",
        skills: directSkills,
        ui: esResult.text ?? "",
      },
    }),
  });

  assert.equal(plannerRetryCount, 1);
  assert.equal(esCallCount, 1);
  assert.match(retryPlannerInstructions, /event-transit-check/);
  assert.match(retryPlannerInstructions, /skill_search/);
  assert.match(directEsInstructions, /SKILL\.md/);
  assert.match(directEsInstructions, /event-transit-check/);
  assert.deepEqual(recovered.usedSkills, ["event-transit-check"]);
  assert.equal(recovered.plannerRetried, true);
  assert.equal(recovered.esAgentCalled, true);
  assert.match(recovered.plannerResult.text ?? "", /大手町プレイスホール/);
  assert.deepEqual(recovered.plannerResult.envelope?.skills, ["event-transit-check"]);
});

test("natural transit question: soft refusal still triggers optional skill recovery", async () => {
  const activeOptionalSkills: ActiveOptionalSkillDefinition[] = [
    { name: "event-transit-check", mcpServers: ["transit"] },
  ];

  let plannerRetryCount = 0;
  let esCallCount = 0;

  const recovered = await recoverOptionalSkillAnswer({
    plannerResult: {
      text: [
        "イベント会場から大船駅への終電について",
        "申し訳ありませんが、会場から大船駅への具体的な終電時刻の算出には対応しておりません。",
        "正確な時刻は乗換案内サービス等でご確認ください。",
      ].join("\n"),
      executedSkills: [],
      envelope: {
        status: "error",
        delegatedTo: "es",
        dataFetchAttempted: true,
        toolCallsCount: 0,
        failureReason: "soft refusal before skill execution",
        skills: [],
        ui: "root = Stack([notice])",
      },
    },
    usedSkills: [],
    activeOptionalSkills,
    failurePatterns: FAILURE_PATTERNS,
    userPrompt:
      "RAG Architecture 東京 Enterprise Meetup - このイベント会場から大船駅への終電を教えて",
    sanitizeSkillNames,
    retryPlannerWithInstructions: async (): Promise<OptionalSkillRecoveryPlannerResult> => {
      plannerRetryCount += 1;
      return {
        text: "対応しておりません。",
        executedSkills: [],
        envelope: {
          status: "error",
          delegatedTo: "es",
          dataFetchAttempted: true,
          toolCallsCount: 0,
          failureReason: "planner still refused",
          skills: [],
          ui: "root = Stack([notice])",
        },
      };
    },
    callEsAgentWithInstructions: async (): Promise<OptionalSkillRecoveryAgentResult> => {
      esCallCount += 1;
      return {
        rawText: "大手町駅から大船駅への終電情報\n23:30頃",
        text: "大手町駅から大船駅への終電情報\n23:30頃",
        executedSkills: ["event-transit-check"],
        outputItemCount: 2,
      };
    },
    mergeEsAgentResult: ({ previousPlannerResult, esResult, directSkills }) => ({
      ...previousPlannerResult,
      text: esResult.text,
      executedSkills: esResult.executedSkills,
      envelope: {
        status: "ok",
        delegatedTo: "es",
        dataFetchAttempted: true,
        toolCallsCount: esResult.outputItemCount ?? 0,
        failureReason: "",
        skills: directSkills,
        ui: esResult.text ?? "",
      },
    }),
  });

  assert.equal(plannerRetryCount, 1);
  assert.equal(esCallCount, 1);
  assert.deepEqual(recovered.usedSkills, ["event-transit-check"]);
  assert.match(recovered.plannerResult.text ?? "", /終電情報/);
});

test("direct es generic answer is ignored unless a skill was actually executed", async () => {
  const activeOptionalSkills: ActiveOptionalSkillDefinition[] = [
    { name: "event-transit-check", mcpServers: ["transit"] },
  ];

  const initialPlannerResult: OptionalSkillRecoveryPlannerResult = {
    text: "乗換案内サービス等でご確認ください。",
    executedSkills: [],
    envelope: {
      status: "error",
      delegatedTo: "es",
      dataFetchAttempted: true,
      toolCallsCount: 0,
      failureReason: "soft refusal before skill execution",
      skills: [],
      ui: "root = Stack([notice])",
    },
  };

  const recovered = await recoverOptionalSkillAnswer({
    plannerResult: initialPlannerResult,
    usedSkills: [],
    activeOptionalSkills,
    failurePatterns: FAILURE_PATTERNS,
    userPrompt:
      "RAG Architecture 東京 Enterprise Meetup - このイベント会場から大船駅への終電を教えて",
    sanitizeSkillNames,
    retryPlannerWithInstructions: async () => initialPlannerResult,
    callEsAgentWithInstructions: async (): Promise<OptionalSkillRecoveryAgentResult> => ({
      rawText: "申し訳ありませんが、詳細な終電情報を正確に取得することができませんでした。",
      text: "申し訳ありませんが、詳細な終電情報を正確に取得することができませんでした。",
      executedSkills: [],
      outputItemCount: 1,
    }),
    mergeEsAgentResult: ({ previousPlannerResult, esResult, directSkills }) => ({
      ...previousPlannerResult,
      text: esResult.text,
      executedSkills: directSkills,
      envelope: {
        ...previousPlannerResult.envelope,
        skills: directSkills,
        ui: esResult.text ?? "",
      },
    }),
  });

  assert.deepEqual(recovered.usedSkills, []);
  assert.equal(recovered.esAgentCalled, true);
  assert.equal(recovered.plannerResult.text, initialPlannerResult.text);
});

test("event-transit-check: direct execution instructions mention skill_search and skill_read", () => {
  const instructions = buildDirectOptionalSkillExecutionInstructions([
    { name: "event-transit-check", mcpServers: ["transit"] },
  ]);

  assert.ok(instructions);
  assert.match(instructions ?? "", /event-transit-check/);
  assert.match(instructions ?? "", /skill_search/);
  assert.match(instructions ?? "", /SKILL\.md/);
});
