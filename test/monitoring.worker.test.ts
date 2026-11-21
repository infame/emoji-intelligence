import { describe, expect, it, vi } from "vitest";
import type { AnalysisBindings } from "../src/model-adapter";
import app from "../src/worker";

const origin = "https://monitoring.test";
const markers = {
  text: "PRIVATE_message_194",
  query: "PRIVATE_query_983",
  path: "PRIVATE_path_376",
  header: "PRIVATE_header_271",
  ip: "203.0.113.74",
  provider: "PRIVATE_provider_638",
  output: "PRIVATE_reading_457",
};
const original = markers.text + " \u{1f642}";
const headers = {
  "Content-Type": "application/json",
  "CF-Connecting-IP": markers.ip,
  "Authorization": "Bearer " + markers.header,
  "User-Agent": markers.header,
  "Cookie": "private=" + markers.header,
};
const analysis = (body: unknown = { mode: "tone", text: original }) => new Request(
  origin + "/api/analyze?private=" + markers.query, { method: "POST", headers, body: JSON.stringify(body) },
);

function modelResult(content = JSON.stringify({ readings: [markers.output] }), finish = "stop") {
  return { choices: [{ finish_reason: finish, message: { content, reasoning_content: markers.provider } }] };
}

function bindings(reserve: () => unknown = () => "allowed", generate: () => unknown = () => modelResult()) {
  return {
    AI_MODES: "tone", AI_TONE_MODEL: "@cf/qwen/qwen3.8-27b", AI_DAILY_NEURONS: "1000",
    ANALYSIS_BUDGET: { getByName: () => ({ reserve }) },
    AI: { run: generate },
  } as unknown as AnalysisBindings;
}

type Event = {
  route: string;
  status: number;
  mode: string | null;
  source: string | null;
  fallback: string;
};

async function observe(request: Request, env: AnalysisBindings, expected: Event) {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const otherSinks = (["error", "warn", "info", "debug"] as const)
    .map(method => vi.spyOn(console, method).mockImplementation(() => {}));
  try {
    const response = await app.fetch(request, env);
    expect(response.status).toBe(expected.status);
    for (const sink of otherSinks) expect(sink).not.toHaveBeenCalled();
    expect(log.mock.calls).toHaveLength(1);
    const [args] = log.mock.calls;
    expect(args).toHaveLength(1);
    const event = args[0];
    // An exact allowlist catches extra fields, including hashed or transformed private values.
    expect(event).toStrictEqual({ event: "worker_request", ...expected, durationMs: expect.any(Number) });
    expect(Number.isSafeInteger(event.durationMs)).toBe(true);
    expect(event.durationMs).toBeGreaterThanOrEqual(0);
    for (const marker of Object.values(markers)) expect(JSON.stringify(event)).not.toContain(marker);
    return { response, durationMs: event.durationMs as number };
  } finally {
    log.mockRestore();
    for (const sink of otherSinks) sink.mockRestore();
  }
}

const tone = { route: "analyze", status: 200, mode: "tone" } as const;
const generic = { mode: null, source: null, fallback: "none" } as const;

describe("privacy-safe Worker request monitoring", () => {
  it("times the whole Tone request and keeps both directions of model text out of its event", async () => {
    const env = bindings(undefined, async () => {
      await new Promise(resolve => setTimeout(resolve, 35));
      return modelResult();
    });
    const { response, durationMs } = await observe(analysis(), env, { ...tone, source: "model", fallback: "none" });
    expect(await response.json()).toMatchObject({ source: "model", original, readings: [markers.output] });
    expect(durationMs).toBeGreaterThanOrEqual(25);
  });

  it("distinguishes an intentional local result from AI fallback", async () => {
    const rules = await observe(analysis({ mode: "checker", text: original }), bindings(), {
      ...tone, mode: "checker", source: "rules", fallback: "none",
    });
    expect(await rules.response.json()).toMatchObject({ source: "rules", original });
    const bypass = await observe(analysis({ mode: "checker", text: markers.text }), bindings(), {
      ...tone, mode: "checker", source: "none", fallback: "none",
    });
    expect(await bypass.response.json()).toMatchObject({ source: "none" });
  });

  it("records bounded admission causes without calling the provider", async () => {
    const generate = vi.fn(() => modelResult());
    for (const [fallback, env] of [
      ["configuration", { ...bindings(undefined, generate), AI_TONE_MODEL: markers.provider }],
      ["rate", bindings(() => "rate", generate)],
      ["budget", bindings(() => "budget", generate)],
      ["budget_error", bindings(() => { throw new Error(markers.provider); }, generate)],
      ["budget_error", bindings(() => markers.provider, generate)],
    ] as const) {
      const { response } = await observe(analysis(), env, { ...tone, source: "rules", fallback });
      expect(await response.json()).toMatchObject({ source: "rules", original, notice: expect.any(String) });
    }
    expect(generate).not.toHaveBeenCalled();
  });

  it("classifies provider exceptions, timeout, truncation and malformed output using fixed causes", async () => {
    for (const [fallback, generate] of [
      ["provider_error", () => { throw new Error(markers.provider); }],
      ["timeout", () => { throw new DOMException(markers.provider, "TimeoutError"); }],
      ["length", () => modelResult(markers.provider, "length")],
      ["invalid_output", () => modelResult(markers.provider)],
      ["invalid_output", () => modelResult("{}", markers.provider)],
    ] as const) {
      const run = vi.fn(generate);
      const { response } = await observe(analysis(), bindings(undefined, run), { ...tone, source: "rules", fallback });
      expect(run).toHaveBeenCalledTimes(1);
      expect(await response.json()).toMatchObject({ source: "rules", original, notice: expect.any(String) });
    }
  });

  it("records catalog and unknown paths using fixed routes, including not-found and bad locale", async () => {
    for (const [path, route, status] of [
      ["/api/emojis?q=" + markers.query, "catalog_search", 200],
      ["/api/emojis/1f6d9?private=" + markers.query, "catalog_detail", 200],
      ["/api/emojis/" + markers.path, "catalog_detail", 404],
      ["/api/emojis?locale=" + markers.query, "catalog_search", 400],
      ["/api/" + markers.path + "?q=" + markers.query, "unmatched", 404],
    ] as const) {
      await observe(new Request(origin + path, { headers }), {}, { ...generic, route, status });
    }
  });

  it("records validation errors without copying unvalidated fields or malformed bodies", async () => {
    const invalid = new Request(origin + "/api/analyze", { method: "POST", headers, body: "{" + markers.text });
    for (const [request, status] of [
      [analysis({ mode: markers.text, text: original }), 400],
      [invalid, 400],
      [analysis({ mode: "tone", text: markers.text.repeat(2000) }), 413],
      [new Request(origin + "/api/analyze", { method: "POST", body: markers.text }), 415],
    ] as const) {
      await observe(request, bindings(), { ...generic, route: "analyze", status });
    }
  });

  it("emits a single status event after an unhandled Worker fault and suppresses the raw exception", async () => {
    for (const failure of [new Error(markers.provider), markers.provider]) {
      const env = { get AI_MODES(): string { throw failure; } };
      const { response } = await observe(analysis(), env, { ...tone, status: 500, source: null, fallback: "none" });
      expect(await response.text()).not.toContain(markers.provider);
    }
  });
});
