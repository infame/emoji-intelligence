// Run with Node 24: node test/proxy-wire.mjs /path/to/matching/portfolio-checkout
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

if (!process.argv[2]) throw Error("Supply the matching portfolio checkout.");
const { proxyEmoji } = await import(pathToFileURL(resolve(process.argv[2], "lib/emoji-proxy.ts")));
const root = fileURLToPath(new URL("../", import.meta.url));
const key = randomBytes(32).toString("hex");
process.env.FLY_APP_NAME = "infame-portfolio";
process.env.EMOJI_PROXY_KEY = key;
const input = { mode: "tone", text: "Okay " + String.fromCodePoint(0x1f642) };
const checker = { ...input, mode: "checker" };
const longIP = "2001:0db8:0000:0000:0000:0000:0000:0051";
const shortIP = "2001:db8::51";
const secondIP = "198.51.100.88";
const thirdIP = "203.0.113.13";
const query = "?sample=a%2Fb&sample=b";
const stem = "/api/analyze";

// Replace only the provider. Requests still go through the real Worker and SQLite Durable Object.
const bundle = await build({
  stdin: { resolveDir: root, contents: `
    import app, { AnalysisBudget } from "./src/worker.ts";
    export { AnalysisBudget };
    export default { fetch(request, env, ctx) {
      const AI = { run: async () => (await env.FAKE_AI.fetch("https://local-model.test")).json() };
      return app.fetch(request, { ...env, AI }, ctx);
    }};
  ` },
  bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"],
});
let modelCalls = 0;
const mf = new Miniflare(convertV4MiniflareOptions({
  cf: false,
  workers: [{
    name: "subject", modules: true, script: bundle.outputFiles[0].text, compatibilityDate: "2026-11-18",
    durableObjects: { ANALYSIS_BUDGET: { className: "AnalysisBudget", useSQLite: true } },
    bindings: { AI_MODES: "tone", AI_TONE_MODEL: "@cf/qwen/qwen3.8-27b", AI_DAILY_NEURONS: "1000", EMOJI_PROXY_KEY: key },
    serviceBindings: { FAKE_AI: () => {
      modelCalls++;
      return Response.json({ choices: [{ finish_reason: "stop", message: {
        content: JSON.stringify({ readings: ["A synthetic reading."] }),
      } }] });
    } },
    outboundService() { throw Error("Outbound network is forbidden."); },
  }],
}));

try {
  const worker = await mf.getWorker("subject");
  const through = (url, init) => worker.fetch(url, init);
  const form = (payload, headers) => ({
    method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json", ...headers },
  });
  const direct = (ip, payload = input, more = {}) =>
    through("https://worker.test" + stem + query, form(payload, { "CF-Connecting-IP": ip, ...more }));
  const mounted = (ip, payload = input, send = through, ipv4Ingress = true) => {
    const request = new Request("https://portfolio.test/emoji" + stem + query, form(payload, {
      "Fly-Client-IP": ip, "CF-Connecting-IP": thirdIP, "X-Forwarded-For": thirdIP,
      "X-Emoji-Proxy-Assertion": "untrusted-input", "X-Emoji-Proxy-Verified": "v1",
    }));
    return proxyEmoji(request, send, ipv4Ingress);
  };
  async function rulesOrModel(pending, source, expectedNotice) {
    const response = await pending;
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.source, source);
    assert.equal(result.original, input.text);
    if (expectedNotice) assert.match(result.notice, expectedNotice);
    return response;
  }

  const signedChecker = await rulesOrModel(mounted(longIP, checker), "rules");
  assert.equal(signedChecker.headers.get("X-Emoji-Proxy-Verified"), "v1");
  const directChecker = await rulesOrModel(direct(shortIP, checker, { "X-Emoji-Proxy-Verified": "v1" }), "rules");
  assert.equal(directChecker.headers.get("X-Emoji-Proxy-Verified"), null);

  const forbidden = await direct(shortIP, input, { "X-Emoji-Proxy-Assertion": "incomplete" });
  assert.equal(forbidden.status, 403);
  const changedQuery = await mounted(longIP, input, (url, init) => through(new URL("?sample=other", url), init));
  assert.equal(changedQuery.status, 403);
  const changedBody = await mounted(longIP, input, (url, init) => through(url, { ...init, body: JSON.stringify(checker) }));
  assert.equal(changedBody.status, 403);

  let unexpectedSends = 0;
  const shouldNotSend = () => { unexpectedSends++; throw Error("Unexpected transport"); };
  assert.equal((await mounted("198.51.100.1, 198.51.100.2", input, shouldNotSend)).status, 503);
  assert.equal((await mounted(longIP, input, shouldNotSend, false)).status, 503);
  delete process.env.EMOJI_PROXY_KEY;
  assert.equal((await mounted(longIP, input, shouldNotSend)).status, 503);
  process.env.EMOJI_PROXY_KEY = key;
  assert.equal(unexpectedSends, 0);

  delete process.env.FLY_APP_NAME;
  const local = await rulesOrModel(mounted(longIP), "rules");
  assert.equal(local.headers.get("X-Emoji-Proxy-Verified"), null);
  process.env.FLY_APP_NAME = "infame-portfolio";
  assert.equal(modelCalls, 0);

  // Keep this short burst within one real minute and outside the admission guard's last UTC minute.
  while (true) {
    const now = new Date();
    const minuteLeft = 60000 - now.getTime() % 60000;
    const lastMinuteOfDay = now.getUTCHours() === 23 && now.getUTCMinutes() === 59;
    if (minuteLeft >= 7000 && !lastMinuteOfDay) break;
    await delay(minuteLeft + 50);
  }
  await rulesOrModel(mounted(longIP), "model");
  await rulesOrModel(direct(shortIP), "model");
  await rulesOrModel(mounted(shortIP), "model");
  await rulesOrModel(direct(shortIP), "rules", /wait a minute/i);
  await rulesOrModel(mounted(secondIP), "model");
  await rulesOrModel(direct(thirdIP), "rules", /allowance is reserved/i);
  assert.equal(modelCalls, 4);

  // Four reservations of 222 leave exactly 112 out of 1,000 in the shared real object.
  const ns = await mf.getDurableObjectNamespace("ANALYSIS_BUDGET", "subject");
  const budget = ns.getByName("all-public-modes");
  assert.equal(await budget.reserve(112, 1000, "f".repeat(64)), "allowed");
  assert.equal(await budget.reserve(1, 1000, "f".repeat(64)), "budget");
  console.log("Signed/unsigned, integrity, fail-closed, rules-only, per-visitor and shared 1000-Neuron checks passed; 4 synthetic provider calls.");
} finally {
  await mf.dispose();
}
