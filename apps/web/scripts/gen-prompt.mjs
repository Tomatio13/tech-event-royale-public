import { techEventSystemPrompt } from "../lib/library.tsx";
import { writeFileSync } from "node:fs";
writeFileSync("generated/system-prompt.txt", techEventSystemPrompt, "utf-8");
console.log(
  "✓ generated/system-prompt.txt (" + techEventSystemPrompt.length + " chars)",
);
