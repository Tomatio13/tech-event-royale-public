export function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:[\w-]+)?\n([\s\S]*?)\n```$/);
  return match?.[1]?.trim() ?? trimmed;
}

export function containsNamedComponentArgs(text: string): boolean {
  return /\b[A-Z][A-Za-z0-9_]*\(\s*[a-zA-Z_][a-zA-Z0-9_]*\s*=/.test(text);
}

export function containsInteractiveControls(text: string): boolean {
  return /\b(?:Form|FormControl|Input|TextArea|Select|DatePicker|Slider|CheckBoxGroup|RadioGroup|SwitchGroup|Buttons|Button)\s*\(/.test(
    text,
  );
}

export function isLikelyValidOpenUi(text: string): boolean {
  const normalized = stripCodeFence(text).trim();
  if (!/^\s*root\s*=/.test(normalized)) return false;
  if (containsNamedComponentArgs(normalized)) return false;
  if (containsInteractiveControls(normalized)) return false;
  return true;
}

export function toFallbackOpenUi(text: string): string {
  const safeText = JSON.stringify(text.trim() || "応答を生成できませんでした。");
  return `root = Stack([MarkDownRenderer(${safeText}, "clear")])`;
}

/**
 * triple-quote（"""…"""）を単一行の "…" に正規化する。
 *
 * 背景: 一部の LLM が MarkDownRenderer 等の長い本文を Python 風の
 * triple-quote で出力することがある。OpenUI Lang 仕様は double-quote のみ
 * だが、パーサーは root を返しつつも """ を 3 つの文字列リテラル
 * （"" + 本文 + ""）と誤読みし、結果的に「2 引数の MarkDownRenderer に 4 引数を
 * 渡した」とみなして excess-args エラーを 1 件出す。Renderer は errors ≥ 1 で
 * 即座に markdown fallback に落ちるため、画面でソースが垂れ流される。
 *
 * ここで triple-quote を先に潰しておけば、パーサー到達前にエラーを消せる。
 */
export function normalizeTripleQuotes(text: string): string {
  return text.replace(/"""([\s\S]*?)"""/g, (_match, inner: string) => {
    // 先頭・末尾の改行/空白を整え、改行は \n に、二重引用符は \" にエスケープ。
    const trimmed = String(inner).replace(/^\s+|\s+$/g, "");
    const escaped = trimmed
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r?\n/g, "\\n");
    return `"${escaped}"`;
  });
}

export function normalizeOpenUiResponse(text: string): string {
  const normalized = normalizeTripleQuotes(stripCodeFence(text));
  return isLikelyValidOpenUi(normalized)
    ? normalized
    : toFallbackOpenUi(normalized);
}
