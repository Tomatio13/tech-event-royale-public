type MastraOutputTextPart = {
  type?: string;
  text?: unknown;
};

type MastraOutputItem = {
  type?: string;
  content?: MastraOutputTextPart[];
};

type MastraLikeResponse = {
  text?: unknown;
  output?: MastraOutputItem[];
};

function extractTextFromOutput(output: MastraOutputItem[] | undefined): string | null {
  if (!Array.isArray(output)) return null;

  const text = output
    .filter((item) => item?.type === "message")
    .flatMap((item) => item.content ?? [])
    .filter((part) => part?.type === "output_text" || part?.type === "text")
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();

  return text || null;
}

export function extractMastraAgentText(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;

  const response = data as MastraLikeResponse;
  if (typeof response.text === "string" && response.text.trim()) {
    return response.text.trim();
  }

  return extractTextFromOutput(response.output);
}
