/**
 * Skill トレース: 応答の生成に使われた Skill 名を OpenUI Lang のフッターとして
 * 応答本体に追記する。
 *
 * 「直前に自己改善でデプロイされた Skill が本当に参照された」ことを
 * 画面上で証明する可観測性フッター。/api/chat がストリーム送出前に適用する。
 *
 * OpenUI Lang は変数定義の順序に依存しないため、既存の root を
 * __skillTraceBody にリネームし、新しい root で本体とフッターを積む。
 */

const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_TRACE_SKILLS = 5;

/**
 * LLM 自己申告を含むため、表示前に形式検証する。
 * 形式不正（パス・記号・長すぎ等）は捨て、重複を除いて上限件数に丸める。
 */
export function sanitizeSkillNames(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const name = value.trim().toLowerCase();
    if (!SKILL_NAME_PATTERN.test(name)) continue;
    seen.add(name);
    if (seen.size >= MAX_TRACE_SKILLS) break;
  }
  return [...seen];
}

/**
 * OpenUI Lang 応答（root = ... で始まる正規化済みテキスト）に
 * 使用 Skill フッターを追記する。skills が空、または本体が OpenUI Lang で
 * ない場合は原文をそのまま返す。
 */
export function appendSkillTraceOpenUi(text: string, skills: string[]): string {
  if (skills.length === 0) return text;
  if (!/^\s*root\s*=/.test(text)) return text;

  const label = `📖 使用したスキル: ${skills
    .map((name) => `skills/${name}/SKILL.md`)
    .join(", ")}`;
  const body = text.replace(/^\s*root\s*=/, "__skillTraceBody =");

  return [
    'root = Stack([__skillTraceBody, __skillTraceNote], "column", "s")',
    body,
    `__skillTraceNote = TextContent(${JSON.stringify(label)}, "small")`,
  ].join("\n");
}
