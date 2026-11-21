import { describe, expect, it, vi } from "vitest";
import type { AnalysisBindings } from "../src/model-adapter";
import { createWorker } from "../src/worker";

const endpoint = "https://worker.test/api/analyze";
const bytes = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b), n => n.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", bytes(s)));
const checker = JSON.stringify({ mode: "checker", text: "Review at 4." });
const tone = JSON.stringify({ mode: "tone", text: "Review at 4." });

async function fixture(configuredKey?: string) {
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]) as CryptoKeyPair;
  const worker = createWorker(configuredKey ?? hex(await crypto.subtle.exportKey("raw", keys.publicKey)));
  const reserve = vi.fn(() => "allowed");
  const run = vi.fn(() => ({ choices: [{ finish_reason: "stop", message: { content: '{"readings":["Neutral."]}' } }] }));
  const env = { AI_MODES: "tone", AI_TONE_MODEL: "@cf/qwen/qwen3.8-27b",
    AI_DAILY_NEURONS: "1000", AI: { run }, ANALYSIS_BUDGET: { getByName: () => ({ reserve }) } } as unknown as AnalysisBindings;
  const post = (body: string, assertion?: string, ip = "2001:0db8:0:0:0:0:0:1", query = "") => {
    const headers = new Headers({ "Content-Type": "application/json", "CF-Connecting-IP": ip });
    if (assertion !== undefined) headers.set("X-Emoji-Proxy-Assertion", assertion);
    return worker.request(endpoint + query, { method: "POST", body, headers }, env);
  };
  async function signature(body: string, age = 0, query = "") {
    const stamp = Math.floor(Date.now() / 1000) - age;
    const day = new Date(stamp * 1000).toISOString().slice(0, 10);
    const key = await sha(day + ":2001:db8::1");
    const material = ["v2", "POST", "/api/analyze" + query, stamp, key, await sha(body)].join("\n");
    const signature = hex(await crypto.subtle.sign("Ed25519", keys.privateKey, bytes(material)));
    return { header: `v2.${stamp}.${key}.${signature}`, key };
  }
  return { post, signature, reserve, run };
}

describe("verified mounted visitor identity", () => {
  it("uses the same daily client key for direct and signed visitors, and marks only verified Checker replies", async () => {
    const f = await fixture();
    const { header, key } = await f.signature(tone);
    expect((await f.post(tone)).status).toBe(200);
    const signedTone = await f.post(tone, header, "192.0.2.22");
    expect(signedTone.status).toBe(200);
    expect(signedTone.headers.has("X-Emoji-Proxy-Verified")).toBe(false);
    expect(f.reserve).toHaveBeenCalledTimes(2);
    expect(f.reserve).toHaveBeenNthCalledWith(1, expect.any(Number), 1000, key);
    expect(f.reserve).toHaveBeenNthCalledWith(2, expect.any(Number), 1000, key);
    const signedChecker = await f.post(checker, (await f.signature(checker, 0, "?x=%2F")).header, "192.0.2.22", "?x=%2F");
    expect(signedChecker.status).toBe(200);
    expect(signedChecker.headers.get("X-Emoji-Proxy-Verified")).toBe("v2");
    expect((await f.post(checker)).headers.has("X-Emoji-Proxy-Verified")).toBe(false);
    expect(f.run).toHaveBeenCalledTimes(2);
  });

  it("serves labeled rules for unverified assertions without reserving or calling AI", async () => {
    const f = await fixture();
    const changedBody = await f.signature(checker);
    const changedQuery = await f.signature(tone, 0, "?x=1");
    const stale = await f.signature(tone, 31);
    const other = await fixture();
    const wrongKey = await other.signature(tone);
    for (const header of ["", "rules-only", "v1", wrongKey.header, changedBody.header, changedQuery.header, stale.header]) {
      const response = await f.post(tone, header);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ source: "rules", original: "Review at 4.", notice: expect.any(String) });
      expect(response.headers.has("X-Emoji-Proxy-Verified")).toBe(false);
    }
    expect(f.reserve).not.toHaveBeenCalled();
    expect(f.run).not.toHaveBeenCalled();
  });

  it("keeps a mounted draft on rules when the verification key is missing and direct admission available", async () => {
    const f = await fixture("");
    const signed = await f.post(tone, (await f.signature(tone)).header);
    expect(signed.status).toBe(200);
    expect(await signed.json()).toMatchObject({ source: "rules", notice: expect.any(String) });
    expect(f.reserve).not.toHaveBeenCalled();
    expect(f.run).not.toHaveBeenCalled();
    const direct = await f.post(tone);
    expect(await direct.json()).toMatchObject({ source: "model" });
    expect(f.reserve).toHaveBeenCalledTimes(1);
    expect(f.run).toHaveBeenCalledTimes(1);
  });

  it("logs only fixed request fields for signed and unverified Tone requests", async () => {
    const f = await fixture();
    const { header } = await f.signature(tone);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      for (const [assertion, source, fallback] of [[header, "model", "none"], ["rules-only", "rules", "configuration"]]) {
        expect((await f.post(tone, assertion)).status).toBe(200);
        expect(log.mock.calls).toEqual([[{
          event: "worker_request", route: "analyze", status: 200, durationMs: expect.any(Number),
          mode: "tone", source, fallback,
        }]]);
        log.mockClear();
      }
    } finally {
      log.mockRestore();
    }
  });
});
