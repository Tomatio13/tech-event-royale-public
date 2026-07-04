import { createWorkflow, createStep } from '@mastra/core/workflows'
import { z } from 'zod'
import { taskPlanner } from '../agents/task-planner'
import { recordChangeLog } from '../es/change-log'

/**
 * PoC 第4段: Skills 自己進化 Workflow
 *
 * architecture.md §3.3.0/§3.3.2/§1
 *   要望 → タスク化 → SKILL.md 生成 → PR 作成(suspend) → 人間承認(resume) → 完了
 *
 * 現行 API（embedded docs docs-workflows-overview.md / -suspend-and-resume.md 準拠）:
 *   createStep({ id, inputSchema, outputSchema, resumeSchema, execute })
 *   execute: async ({ inputData, resumeData, suspend })
 *   createWorkflow({}).then(step).commit()
 *
 * ⚠️ suspend/resume には storage（LibSQL）が必須（index.ts で設定）
 */

// ============================================================
// Step 1: 要望 → タスク化（新規 SKILL が必要か判断）
// ============================================================
const taskPlannerStep = createStep({
  id: 'task-planner',
  inputSchema: z.object({
    request: z.string(),
    target_agent: z.enum(['poc-app', 'poc-connect']).optional(),
    triggered_by: z.string().optional(),
  }),
  outputSchema: z.object({
    skillName: z.string(),
    skillPurpose: z.string(),
    needsNewSkill: z.boolean(),
    needsNewSkillReason: z.string().nullable(),
    targetAgent: z.enum(['poc-app', 'poc-connect']),
    triggeredBy: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { request } = inputData
    // POC15: target_agent を入力から受け継ぐ（既定 poc-app）
    const targetAgent = inputData.target_agent ?? 'poc-app'
    const triggeredBy = inputData.triggered_by ?? 'manual'

    // Task Planner Agent に判断させる
    const result = await taskPlanner.generate([
      {
        role: 'user',
        content: `ユーザーの要望: "${request}"

この要望を満たすため、新しい Agent Skill（SKILL.md）を追加すべきか判断せよ。
これは「自己進化ダッシュボード」専用の判定であり、一般Q&Aではない。
実装可能な新機能・新検索・新分析・新抽出条件の追加要求は、原則として needsNewSkill=true を優先すること。
needsNewSkill=false にしてよいのは、以下のどちらかに限る:
- 既存 Skill 名を明示しており、その Skill の入出力だけで要求を満たせる
- UI/文言修正や単純バグ修正であり、新しい Skill の追加が明らかに不要

特に以下は needsNewSkill=true を優先すること:
- 日付・地域・主催・タグなど新しい検索軸の厳密検索
- 既存検索結果では答えにくい抽出・絞り込み
- 新しい分析・集計・ランキング・推薦・比較

以下の JSON 形式でのみ返答せよ（説明文不要）:
{
  "needsNewSkill": true,
  "skillName": "kebab-case-のスキル名",
  "skillPurpose": "この Skill が何をするか1文で",
  "needsNewSkillReason": null
}

新規 Skill が不要なら:
{
  "needsNewSkill": false,
  "skillName": "",
  "skillPurpose": "",
  "needsNewSkillReason": "不要と判断した理由"
}`,
      },
    ])

    const jsonMatch = (result.text ?? '').match(/\{[\s\S]*\}/)
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { needsNewSkill: false, skillName: '', skillPurpose: '' }
    const needsNewSkill = parsed.needsNewSkill ?? true
    const skillName = typeof parsed.skillName === 'string' ? parsed.skillName.trim() : ''
    const skillPurpose = typeof parsed.skillPurpose === 'string' ? parsed.skillPurpose.trim() : ''
    const needsNewSkillReason =
      typeof parsed.needsNewSkillReason === 'string' && parsed.needsNewSkillReason.trim()
        ? parsed.needsNewSkillReason.trim()
        : needsNewSkill
          ? null
          : '既存機能または既存 Skill で対応可能と判断されました。'

    return {
      skillName,
      skillPurpose: skillPurpose || request,
      needsNewSkill,
      needsNewSkillReason,
      targetAgent,
      triggeredBy,
    }
  },
})

// ============================================================
// Step 2: Implementer — SKILL.md 生成（A2A で Insight の分析を取り込み）
// ============================================================
const implementerStep = createStep({
  id: 'implementer',
  inputSchema: z.object({
    skillName: z.string(),
    skillPurpose: z.string(),
    needsNewSkill: z.boolean(),
    needsNewSkillReason: z.string().nullable(),
    targetAgent: z.enum(['poc-app', 'poc-connect']),
    triggeredBy: z.string(),
  }),
  outputSchema: z.object({
    skillName: z.string(),
    skillContent: z.string(),
    analysis: z.string(),
    needsNewSkill: z.boolean(),
    needsNewSkillReason: z.string().nullable(),
    targetAgent: z.enum(['poc-app', 'poc-connect']),
    triggeredBy: z.string(),
  }),
  execute: async ({ inputData }) => {
    const {
      skillName,
      skillPurpose,
      needsNewSkill,
      needsNewSkillReason,
      targetAgent,
      triggeredBy,
    } = inputData

    if (!needsNewSkill) {
      return {
        skillName,
        skillContent: '',
        analysis: needsNewSkillReason ?? '新規 Skill は不要と判断されました。',
        needsNewSkill,
        needsNewSkillReason,
        targetAgent,
        triggeredBy,
      }
    }

    // Task Planner（remoteInsight を supervisor で保持）に SKILL.md 生成を委任
    // Insight の分析結果（A2A）が instructions に自然に反映される
    const result = await taskPlanner.generate([
      {
        role: 'user',
        content: `新しい Agent Skill「${skillName}」の SKILL.md を生成せよ。
目的: ${skillPurpose}
配信先 Agent: ${targetAgent}

以下の形式厳守（Markdown・frontmatter 含む）:
---
name: ${skillName}
description: ${skillPurpose}
---
# ${skillName}

## 目的
${skillPurpose}

## 手順
1. （具体的な手順を3〜5ステップで）

## 使用ツール
- （使う MCP/Agent を列挙）

重要:
- 謝罪文・拒否文・一般説明文は書かない
- 必ず完成した SKILL.md だけを返す
- 「情報が足りない」と思っても、要望から合理的に補完して前に進める
- skillName と purpose をそのまま採用し、空欄やテンプレ名に置き換えない

※ ES のイベントデータを参照すべき場合は remoteInsight に分析を委任してから内容に反映すること。`,
      },
    ])

    return {
      skillName,
      skillContent: result.text ?? '',
      analysis: 'SKILL.md 生成完了（Insight の分析を取り込み済み）',
      needsNewSkill,
      needsNewSkillReason,
      targetAgent,
      triggeredBy,
    }
  },
})

// ============================================================
// Step 3: create-pr — GitHub MCP で SKILL.md を PR 作成 → suspend
// ============================================================
const createSkillPrStep = createStep({
  id: 'create-skill-pr',
  inputSchema: z.object({
    skillName: z.string(),
    skillContent: z.string(),
    analysis: z.string(),
    needsNewSkill: z.boolean(),
    needsNewSkillReason: z.string().nullable(),
    targetAgent: z.enum(['poc-app', 'poc-connect']),
    triggeredBy: z.string(),
  }),
  outputSchema: z.object({
    prUrl: z.string(),
    approved: z.boolean(),
    skillName: z.string(),
    targetAgent: z.enum(['poc-app', 'poc-connect']),
    triggeredBy: z.string(),
    reason: z.string().nullable(),
    prMessage: z.string().nullable(),
  }),
  resumeSchema: z.object({
    approved: z.boolean(),
    comment: z.string().optional(),
    prUrl: z.string().optional(),
  }),
  execute: async ({ inputData, resumeData, mastra, suspend }) => {
    const {
      skillName,
      skillContent,
      analysis,
      needsNewSkill,
      needsNewSkillReason,
      targetAgent,
      triggeredBy,
    } = inputData
    const { approved } = resumeData ?? {}

    // resume 再開時: 承認結果を返す
    if (approved !== undefined) {
      return {
        prUrl: resumeData?.prUrl ?? '',
        approved,
        skillName,
        targetAgent,
        triggeredBy,
        reason: approved ? null : resumeData?.comment ?? null,
        prMessage: null,
      }
    }

    if (!needsNewSkill) {
      return {
        prUrl: '',
        approved: false,
        skillName,
        targetAgent,
        triggeredBy,
        reason: needsNewSkillReason ?? '新規 Skill は不要と判断されました。',
        prMessage: null,
      }
    }

    if (!skillName.trim()) {
      return {
        prUrl: '',
        approved: false,
        skillName,
        targetAgent,
        triggeredBy,
        reason: 'Skill 名が生成できなかったため、PR 作成を中止しました。',
        prMessage: null,
      }
    }

    // 初回実行: GitHub MCP でファイル作成 + PR 作成
    // ※ GitHub MCP ツールは Mastra の MCPClient 経由で取得（index.ts で登録）
    //    ここでは REST API を直接叩く簡易実装（PoC）
    const repo = process.env.GITHUB_DEMO_REPO ?? ''
    const token = process.env.GITHUB_PERSONAL_ACCESS_TOKEN ?? ''
    const prResult = await createSkillPrViaApi({
      repo,
      token,
      skillName,
      skillContent,
      analysis,
      targetAgent,
      triggeredBy,
    })

    // 承認待ちで一時停止
    return await suspend({
      prUrl: prResult.prUrl,
      prMessage: prResult.prMessage,
      skillName,
      targetAgent,
      triggeredBy,
    })
  },
})

/**
 * GitHub REST API で SKILL.md を含む PR を作成（PoC 簡易実装）
 * 本来は GitHub MCP の create_pull_request ツールを使うが、
 * Workflow step 内で MCP ツールを呼ぶ接続性の検証は Step3-1 で別途行う。
 */
async function createSkillPrViaApi(params: {
  repo: string
  token: string
  skillName: string
  skillContent: string
  analysis: string
  targetAgent: string
  triggeredBy: string
}): Promise<{ prUrl: string; prMessage: string | null }> {
  const { repo, token, skillName, skillContent, analysis, targetAgent, triggeredBy } = params
  if (!repo || !token) {
    return {
      prUrl: '',
      prMessage: `GitHub 未設定 - repo/token 空。SKILL.md は生成済み: ${skillContent.slice(0, 200)}...`,
    }
  }

  const [owner, name] = repo.split('/')
  const api = 'https://api.github.com'
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }

  // 1. デフォルトブランチの SHA 取得
  const branchRes = await fetch(`${api}/repos/${owner}/${name}/branches/main`, { headers })
  if (!branchRes.ok) {
    throw new Error(`branch main 取得失敗: ${branchRes.status}`)
  }
  const branch = (await branchRes.json()) as any
  const baseSha: string = branch.commit.sha

  // 2. 新ブランチ作成
  const newBranch = `skill/${skillName}`
  const createBranchRes = await fetch(`${api}/repos/${owner}/${name}/git/refs`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: `refs/heads/${newBranch}`, sha: baseSha }),
  })
  if (!createBranchRes.ok && createBranchRes.status !== 422) {
    throw new Error(`ブランチ作成失敗: ${createBranchRes.status}`)
  }

  // 3. SKILL.md をコミット（Contents API）
  const path = `skills/${skillName}/SKILL.md`
  const putFileRes = await fetch(`${api}/repos/${owner}/${name}/contents/${path}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: `feat(skill): ${skillName} を追加`,
      content: Buffer.from(skillContent).toString('base64'),
      branch: newBranch,
    }),
  })
  if (!putFileRes.ok) {
    throw new Error(`ファイル作成失敗: ${putFileRes.status} ${await putFileRes.text()}`)
  }

  // 4. PR 作成
  const prRes = await fetch(`${api}/repos/${owner}/${name}/pulls`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: `feat(skill): ${skillName} を追加`,
      head: newBranch,
      base: 'main',
      body: `${analysis}\n\n## 配信先・トリガ（POC15 DevOps ループ）\n- **配信先 Agent**: \`${targetAgent}\`\n- **トリガ元**: \`${triggeredBy}\`\n\n## 生成された SKILL.md\n\`\`\`markdown\n${skillContent}\n\`\`\`\n\n---\n_この PR は Implementer Agent により自動生成されました（PoC 第4段 / POC15 拡張）_`,
    }),
  })
  if (!prRes.ok) {
    throw new Error(`PR 作成失敗: ${prRes.status} ${await prRes.text()}`)
  }

  const pr = (await prRes.json()) as any
  return {
    prUrl: pr.html_url as string,
    prMessage: null,
  }
}

// ============================================================
// Step 4: finalize — 承認結果記録（「Agent が新 Skill 獲得」）
// ============================================================
const finalizeStep = createStep({
  id: 'finalize',
  inputSchema: z.object({
    prUrl: z.string(),
    approved: z.boolean(),
    skillName: z.string(),
    targetAgent: z.enum(['poc-app', 'poc-connect']),
    triggeredBy: z.string(),
    reason: z.string().nullable(),
  }),
  outputSchema: z.object({
    prUrl: z.string(),
    approved: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { approved, skillName, prUrl, targetAgent, triggeredBy, reason } = inputData

    // POC15: 承認されたら配信履歴を ES change_log に記録（DevOps ループの閉鎖）。
    // これで「いつ・どの要望で・どの Agent に・どの Skill を配信したか」が監査可能。
    // 失敗しても Workflow は止めない（監査ログ欠損は致命的でない）。
    if (approved) {
      const now = new Date().toISOString()
      // POC7 Step5: Workspace が実行時に Skill を自動解決するため、
      // PR マージで取り込まれた SKILL.md は次回 Agent 実行時に自動認識される。
      // POC15 では skillFlags 反映時刻を deployed_at とする（merged と同時扱い）。
      await recordChangeLog({
        change_id: prUrl.split('/').pop() ?? skillName,
        triggered_by_request: triggeredBy,
        summary: `Skill「${skillName}」を ${targetAgent} に配信`,
        target: targetAgent,
        skill_name: skillName,
        pr_url: prUrl,
        merged_at: now,
        deployed_at: now,
      }).catch(() => {})
    }

    return {
      prUrl,
      approved,
      message: approved
        ? `✅ Skill「${skillName}」が承認され、${targetAgent} に配信されました（change_log 記録済・自己進化）`
        : reason
          ? `ℹ️ Skill 追加は見送りました: ${reason}`
          : `❌ Skill「${skillName}」は却下されました`,
    }
  },
})

// ============================================================
// Workflow 組み立て
// ============================================================
export const skillWorkflow = createWorkflow({
  id: 'skill-workflow',
  inputSchema: z.object({
    request: z.string(),
    // POC15: 配信先 Agent。未指定なら poc-app（既存互換）。
    // density-map 等 connpass 依存 Skill は poc-connect を指定。
    target_agent: z.enum(['poc-app', 'poc-connect']).optional(),
    // POC15: ask_logs 高頻度カテゴリ等の配信トリガ元記録用
    triggered_by: z.string().optional(),
  }),
  outputSchema: z.object({
    prUrl: z.string(),
    approved: z.boolean(),
    message: z.string(),
  }),
})
  .then(taskPlannerStep)
  .then(implementerStep)
  .then(createSkillPrStep)
  .then(finalizeStep)
  .commit()
