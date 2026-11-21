import { expect, it, vi } from "vitest";
import app from "../src/worker";
import type { AnalysisBindings } from "../src/model-adapter";
import type { AnalysisResult } from "../src/analysis-rules";

const smile = "\u{1f642}";
const engineer = "\u{1f469}\u{1f3fd}\u200d\u{1f4bb}";
const flag = "\u{1f1e8}\u{1f1e6}";
const keycap = "1\ufe0f\u20e3";

it("returns a local reading of a lone reaction, flag, keycap and combination without reserving inference", async () => {
  const reserve = vi.fn(() => "allowed");
  const run = vi.fn();
  const bindings = {
    AI_MODES: "checker,composer,tone", AI_MODEL: "@cf/qwen/qwen3.8-27b", AI_DAILY_NEURONS: "1000",
    AI: { run }, ANALYSIS_BUDGET: { getByName: () => ({ reserve }) },
  } as unknown as AnalysisBindings;
  for (const mode of ["checker", "composer", "tone"]) {
    for (const [text, names] of [
      [smile, ["slightly smiling face"]],
      [engineer, ["woman technologist"]],
      [flag, ["Canada"]],
      [keycap, ["keycap"]],
      [` ${engineer}!\n${flag} `, ["woman technologist", "Canada"]],
    ] as const) {
      const response = await app.request("https://test/api/analyze", {
        method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.2" },
        body: JSON.stringify({ mode, text }),
      }, bindings);
      expect(response.status).toBe(200);
      const result: AnalysisResult = await response.json();
      expect(result).toMatchObject({ original: text, source: "rules" });
      expect(result.variants).not.toContain(text);
      for (const name of names) expect(result.readings.join(" ")).toContain(name);
      expect(result.notice).toBeUndefined();
      if (mode === "tone" && text === smile) expect(result.overall?.reading).toContain("acknowledgment");
      for (const hit of result.occurrences) expect(text.slice(hit.start, hit.end)).toBe(hit.original);
    }
  }
  expect(run).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
});
