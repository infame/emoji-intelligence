import prompts from "./data/analysis-prompts.json" with { type: "json" };
import type { AnalysisInput } from "./analysis-input";

export const completionCap = 640;

export function modelRequest(input: AnalysisInput) {
  const { locale, text: message, audience, style, density, mode } = input;
  const payload = mode === "composer" ? { locale, message, style, density }
    : mode === "tone" ? { locale, message, audience } : { locale, message, audience, context: "" };
  return {
    messages: [
      { role: "system" as const, content: prompts[mode] },
      { role: "user" as const, content: JSON.stringify(payload) },
    ],
    temperature: 0.2,
    max_completion_tokens: completionCap,
    stream: false as const,
  };
}
