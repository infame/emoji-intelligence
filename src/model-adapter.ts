import type { AnalysisInput } from "./analysis-input";
import type { AnalysisBudget } from "./analysis-budget";
import { deadlineMs } from "./analysis-budget";
import { notice, type AnalysisResult } from "./analysis-rules";
import { completionCap, modelRequest } from "./model-contract";
import { decodeModelContent } from "./model-output";

export interface AnalysisBindings {
  AI?: Ai;
  ANALYSIS_BUDGET?: DurableObjectNamespace<AnalysisBudget>;
  AI_MODES?: string;
  AI_MODEL?: string;
  AI_CHECKER_MODEL?: string;
  AI_COMPOSER_MODEL?: string;
  AI_TONE_MODEL?: string;
  AI_DAILY_NEURONS?: string;
}

const rates = {
  "@cf/qwen/qwen3.8-27b": { input: 40909, output: 290909 },
  "@cf/google/gemma-4-26b-a4b-it": { input: 9091, output: 27273 },
} as const;

function supported(id: string): id is keyof typeof rates {
  return Object.hasOwn(rates, id);
}

async function clientKey(ip: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const bytes = new TextEncoder().encode(`${day}:${ip}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

export type ModelFallback = "configuration" | "rate" | "budget" | "budget_error" |
  "timeout" | "provider_error" | "length" | "invalid_output";

export async function analyzeWithModel(input: AnalysisInput, local: AnalysisResult, bindings: AnalysisBindings,
    ip: string | undefined, onFallback?: (cause: ModelFallback) => void): Promise<AnalysisResult> {
  const enabled = bindings.AI_MODES?.split(",").map(mode => mode.trim());
  if (local.source === "none" || !enabled?.includes(input.mode)) return local;
  const fallback = (cause: ModelFallback) => {
    onFallback?.(cause);
    const reason = cause === "rate" || cause === "budget" ? cause : "unavailable";
    return { ...local, notice: notice(input.locale, reason) };
  };
  const overrides = { checker: bindings.AI_CHECKER_MODEL, composer: bindings.AI_COMPOSER_MODEL, tone: bindings.AI_TONE_MODEL };
  const model = overrides[input.mode] ?? bindings.AI_MODEL ?? "";
  if (!supported(model) || !bindings.AI || !bindings.ANALYSIS_BUDGET || !ip) return fallback("configuration");
  const body = modelRequest(input);
  const price = rates[model];
  // UTF-8 byte length plus room for the chat template bounds the usual input-token charge.
  const maxInput = new TextEncoder().encode(JSON.stringify(body.messages)).byteLength + 256;
  const reservation = Math.ceil((maxInput * price.input + completionCap * price.output) / 1e6);
  try {
    const budget = bindings.ANALYSIS_BUDGET.getByName("all-public-modes");
    const decision = await budget.reserve(reservation, Number(bindings.AI_DAILY_NEURONS), await clientKey(ip));
    if (decision === "budget" || decision === "rate") return fallback(decision);
    if (decision !== "allowed") return fallback("budget_error");
  } catch {
    return fallback("budget_error");
  }

  // Keep the full reservation even if the provider fails or the reader leaves mid-request.
  const signal = AbortSignal.timeout(deadlineMs);
  try {
    const answer = await bindings.AI.run(model, body, { signal });
    const choice = answer?.choices?.[0];
    if (choice?.finish_reason === "length") return fallback("length");
    const decoded = choice?.finish_reason === "stop" && decodeModelContent(input, choice.message?.content);
    return decoded ? { ...local, ...decoded, source: "model" } : fallback("invalid_output");
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) return fallback("timeout");
    return fallback("provider_error");
  }
}
