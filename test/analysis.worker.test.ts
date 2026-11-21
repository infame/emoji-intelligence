import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { AnalysisResult } from "../src/analysis-rules";
import type { AnalysisBindings } from "../src/model-adapter";
import app from "../src/worker";

const origin = "https://analysis.test/api/analyze";
const grin = "\u{1f642}";
const engineer = "\u{1f469}\u{1f3fd}\u200d\u{1f4bb}";

const init = (value: unknown) => ({
  method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.55" },
  body: JSON.stringify(value),
});

async function analyze(input: unknown): Promise<AnalysisResult> {
  const response = await exports.default.fetch(origin, init(input));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return response.json();
}

describe("analysis over HTTP", () => {
  it("preserves the original, detects whole clusters and suggests a grounded alternative", async () => {
    const text = `Thanks ${engineer} for the fix ${grin}`;
    const result = await analyze({ mode: "checker", text });
    expect(result).toMatchObject({ original: text, source: "rules", variants: [`Thanks ${engineer} for the fix`] });
    expect(result.occurrences.map(o => text.slice(o.start, o.end))).toEqual([engineer, grin]);
    expect(result.readings.join(" ")).toMatch(/Thanks/);
    const ambiguous = await analyze({ mode: "checker", text: "Okay " + grin });
    expect(ambiguous.readings.join(" ")).toMatch(/acknowledgment/);
    const factual = "Pack 2\ufe0f\u20e3 bags";
    expect((await analyze({ mode: "checker", text: factual })).variants).toEqual([factual]);
  });

  it("keeps a requested reply symbol but can neutralize an acknowledgment", async () => {
    const instruction = "Please reply with " + grin;
    const reply = await analyze({ mode: "checker", text: instruction });
    expect(reply).toMatchObject({ source: "rules", original: instruction, variants: [] });
    const acknowledgment = await analyze({ mode: "checker", text: "Okay " + grin });
    expect(acknowledgment).toMatchObject({ source: "rules", original: "Okay " + grin, variants: ["Okay"] });
  });

  it("recognizes the no-emoji bypass even with inference explicitly eligible", async () => {
    const result = await app.request(origin, init({ mode: "checker", text: "Thanks for the fix" }), {
      AI_MODES: "checker", AI_MODEL: "@cf/qwen/qwen3.8-27b",
      get AI() { throw Error("Provider must not be accessed"); },
    });
    expect(await result.json()).toMatchObject({ original: "Thanks for the fix", source: "none", occurrences: [], variants: [] });
  });

  it("changes density and style without touching any original wording", async () => {
    const text = "Bring two blue folders to Room 17 at 09:20.";
    const sparse = await analyze({ mode: "composer", text, style: "professional", density: "minimal" });
    const dense = await analyze({ mode: "composer", text, style: "playful", density: "expressive" });
    expect(sparse.variants).toHaveLength(2);
    expect(dense.variants).toHaveLength(2);
    expect(new Set([...sparse.variants, ...dense.variants]).size).toBe(4);
    for (const variant of dense.variants) {
      expect(variant.startsWith(text + " ")).toBe(true);
      expect(variant.slice(text.length + 1).split(" ")).toHaveLength(3);
    }
  });

  it("grounds audience-specific readings in the actual condition and emoji", async () => {
    const view = (text: string, audience: string) => analyze({ mode: "tone", text, audience });
    const original = "I can send the sample after approval. " + grin;
    const client = await view(original, "client");
    const friend = await view(original, "friend");
    expect(client.original).toBe(original);
    expect(client.readings.join(" ")).toContain("after approval");
    expect(client.readings).not.toEqual(friend.readings);
    expect((await view(original.replace("after", "before"), "client")).readings.join(" ")).toContain("before approval");
  });

  it("rejects invalid media, JSON, oversized bodies, invalid controls and long text", async () => {
    for (const input of [{ mode: "catalog", text: "x" }, { mode: "composer", text: " " }, { mode: "tone", text: "x".repeat(1001) },
      { mode: "tone", text: "hello", audience: "CEO" }, { mode: "composer", text: "x", density: "extreme" }]) {
      expect((await exports.default.fetch(origin, init(input))).status).toBe(400);
    }
    expect((await exports.default.fetch(origin, { method: "POST", body: "text" })).status).toBe(415);
    expect((await exports.default.fetch(origin, { ...init({}), body: "{" })).status).toBe(400);
    expect((await exports.default.fetch(origin, init({ mode: "tone", text: "x".repeat(18000) }))).status).toBe(413);
  });
});

describe("AI admission and adapter", () => {
  const model = "@cf/qwen/qwen3.8-27b";
  function fixture(provider: () => unknown, reserve: () => string) {
    const calls = { model: 0, budget: 0 };
    const bindings = {
      AI_MODES: "checker", AI_MODEL: model, AI_DAILY_NEURONS: "800",
      ANALYSIS_BUDGET: { getByName: () => ({ reserve() { calls.budget++; return reserve(); } }) },
      AI: { async run(name: string, body: {max_completion_tokens: number}) {
        calls.model++;
        expect(name).toBe(model);
        expect(body.max_completion_tokens).toBe(640);
        return provider();
      } },
    } as unknown as AnalysisBindings;
    return { calls, send: async () => (await app.request(origin, init({ mode: "checker", text: "Okay " + grin }), bindings)).json() as Promise<AnalysisResult> };
  }

  it("uses an explicit model, bounds inference and accepts validated completed output", async () => {
    const f = fixture(() => ({ choices: [{ finish_reason: "stop", message: {
      content: JSON.stringify({ readings: ["A brief acknowledgment."], rewrite: "Okay" }),
    } }] }), () => "allowed");
    expect(await f.send()).toMatchObject({ source: "model", readings: ["A brief acknowledgment."], variants: ["Okay"] });
    expect(f.calls).toEqual({ budget: 1, model: 1 });
  });

  it("labels local fallback and retains the original on budget, rate, incomplete output and provider failure", async () => {
    for (const gate of ["budget", "rate"]) {
      const f = fixture(() => { throw Error("No request expected"); }, () => gate);
      expect(await f.send()).toMatchObject({ source: "rules", original: "Okay " + grin, notice: expect.any(String) });
      expect(f.calls.model).toBe(0);
    }
    for (const fail of [() => ({ choices: [{ finish_reason: "length", message: { content: "{" } }] }), () => { throw Error("timeout"); }]) {
      const f = fixture(fail, () => "allowed");
      expect(await f.send()).toMatchObject({ source: "rules", occurrences: [{ original: grin }], notice: expect.any(String) });
      expect(f.calls.model).toBe(1);
    }
  });

  it("serializes competing reservations in real workerd storage", async () => {
    const ns = (env as unknown as AnalysisBindings).ANALYSIS_BUDGET!;
    const singleton = ns.getByName(crypto.randomUUID());
    const stamp = Date.now();
    const gates = await Promise.all(Array.from({ length: 6 }, () => singleton.reserve(10, 30, "a".repeat(64))));
    if (new Date(stamp + 60000).getUTCDate() !== new Date(stamp).getUTCDate()) {
      expect(gates).toEqual(Array(6).fill("budget"));
      return;
    }
    expect(gates.filter(gate => gate === "allowed")).toHaveLength(3);
    expect(gates.filter(gate => gate === "budget")).toHaveLength(3);
    const visitor = ns.getByName(crypto.randomUUID());
    for (let n = 0; n < 3; n++) expect(await visitor.reserve(10, 900, "b".repeat(64))).toBe("allowed");
    expect(await visitor.reserve(10, 900, "b".repeat(64))).toBe("rate");
    expect(await visitor.reserve(10, 900, "c".repeat(64))).toBe("allowed");
  });
});
