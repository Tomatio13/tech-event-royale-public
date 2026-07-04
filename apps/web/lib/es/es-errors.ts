/**
 * Elasticsearch クライアント例外の分類ヘルパ。
 * 「ES に到達できません」を、接続失敗と集計失敗で誤表示しないための共通処理。
 */

type EsErrorBody = {
  error?: {
    type?: string;
    reason?: string;
  };
};

export function getEsErrorType(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const meta = (error as { meta?: { body?: EsErrorBody } }).meta;
  return meta?.body?.error?.type ?? null;
}

export function getEsErrorReason(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const meta = (error as { meta?: { body?: EsErrorBody } }).meta;
  return meta?.body?.error?.reason ?? null;
}

export function isMissingEsIndexError(error: unknown): boolean {
  const type = getEsErrorType(error);
  if (type === "index_not_found_exception") return true;
  if (!(error instanceof Error)) return false;
  return error.message.includes("index_not_found_exception");
}

/** 本当に ES ホストへ TCP/TLS 接続できない場合のみ true */
export function isEsHostUnreachableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message;
  const code = (error as NodeJS.ErrnoException).code;
  if (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "ETIMEDOUT"
  ) {
    return true;
  }
  return (
    /ECONNREFUSED/i.test(msg) ||
    /ENOTFOUND/i.test(msg) ||
    /fetch failed/i.test(msg) ||
    /No Living connections/i.test(msg)
  );
}
