// Run with Node 24: node test/proxy-wire.mjs /path/to/matching/portfolio-checkout
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

if (!process.argv[2]) throw Error("Supply the matching portfolio checkout.");
const { proxyEmoji } = await import(pathToFileURL(resolve(process.argv[2], "lib/emoji-proxy.ts")));
const root = fileURLToPath(new URL("../", import.meta.url));
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const encodedKey = key => key.export({ type: "pkcs8", format: "der" }).toString("base64");
const signingKey = encodedKey(privateKey);
const wrongKey = encodedKey(generateKeyPairSync("ed25519").privateKey);
process.env.FLY_APP_NAME = "infame-portfolio";
process.env.EMOJI_PROXY_PRIVATE_KEY = signingKey;

const input = { mode: "tone", text: "Okay " + String.fromCodePoint(0x1f642) };
const checker = { ...input, mode: "checker" };
const longIP = "2001:0db8:0000:0000:0000:0000:0000:0051";
const shortIP = "2001:db8::51";
const secondIP = "198.51.100.88";
const thirdIP = "203.0.113.13";
const query = "?sample=a%2Fb&sample=b";
const stem = "/api/analyze";

// The injected provider is local. The spy forwards every reservation to the real SQLite Durable Object.
const bundle = await build({
  stdin: { resolveDir: root, contents: `
    import { createWorker, AnalysisBudget } from "./src/worker.ts";
    export { AnalysisBudget };
    const app = createWorker(${JSON.stringify(pubHex)});
    export default { async fetch(request, env, ctx) {
      const AI = { run: async () => (await env.FAKE_AI.fetch("https://local-model.test")).json() };
      const logs = [], charges = [];
      const ANALYSIS_BUDGET = { getByName(name) {
        const obj = env.ANALYSIS_BUDGET.getByName(name);
        return { reserve(...args) { charges.push(args[0]); return obj.reserve(...args); } };
      } };
      const original = {};
      for (const kind of ["log","error","warn","info","debug"]) {
        original[kind] = console[kind];
        console[kind] = (...args) => logs.push({ kind, args });
      }
      try { return await app.fetch(request, { ...env, AI, ANALYSIS_BUDGET }, ctx); }
      finally {
        Object.assign(console, original);
        await env.OBSERVE.fetch("https://local-monitor.test", { method: "POST", body: JSON.stringify({ logs, charges }) });
      }
    }};
  ` },
  bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"],
});

async function safeMinute() {
  while (true) {
    const now = new Date();
    const minuteLeft = 60000 - now.getTime() % 60000;
    const lastMinuteOfDay = now.getUTCHours() === 23 && now.getUTCMinutes() === 59;
    if (minuteLeft >= 7000 && !lastMinuteOfDay) return;
    await delay(minuteLeft + 50);
  }
}

async function scenario(mixed) {
  let modelCalls = 0;
  const observations = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    cf: false,
    workers: [{
      name: "subject", modules: true, script: bundle.outputFiles[0].text, compatibilityDate: "2026-11-18",
      durableObjects: { ANALYSIS_BUDGET: { className: "AnalysisBudget", useSQLite: true } },
      bindings: { AI_MODES: "tone", AI_TONE_MODEL: "@cf/qwen/qwen3.8-27b", AI_DAILY_NEURONS: "1000" },
      serviceBindings: {
        FAKE_AI: () => {
          modelCalls++;
          return Response.json({ choices: [{ finish_reason: "stop", message: {
            content: JSON.stringify({ readings: ["A synthetic reading."] }),
          } }] });
        },
        OBSERVE: async request => {
          observations.push(await request.json());
          return new Response(null);
        },
      },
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
    const mounted = async (ip, payload = input, send = through, trustedIngress = true) => {
      const request = new Request("https://portfolio.test/emoji" + stem + query, form(payload, {
        ...(ip ? { "Fly-Client-IP": ip } : {}), "CF-Connecting-IP": thirdIP, "X-Forwarded-For": thirdIP,
        "X-Emoji-Proxy-Assertion": "untrusted-input", "X-Emoji-Proxy-Verified": "v2",
      }));
      // Request telemetry belongs to the Worker. Keep signer inputs and assertions out of Node logs.
      const original = {};
      let proxyLogs = 0;
      for (const level of ["log", "info", "debug", "warn", "error"]) {
        original[level] = console[level];
        console[level] = () => { proxyLogs++; };
      }
      try {
        const response = await proxyEmoji(request, send, trustedIngress);
        assert.equal(proxyLogs, 0);
        return response;
      } finally {
        Object.assign(console, original);
      }
    };
    let checked = 0;
    async function check(pending, source, fallback = "none", mode = "tone") {
      const response = await pending;
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.source, source);
      assert.equal(result.original, input.text);
      if (fallback !== "none") {
        const labels = { configuration: /unavailable.*local suggestions/i, rate: /wait a minute/i, budget: /allowance is reserved/i };
        assert.match(result.notice, labels[fallback]);
      }
      assert.equal(observations.length, ++checked);
      const { logs } = observations.at(-1);
      // Compare only names and bounded primitives; don't print raw log arguments on a failure.
      assert.ok(logs.length === 1 && logs[0].kind === "log" && logs[0].args.length === 1);
      const event = logs[0].args[0];
      assert.deepEqual(Object.keys(event).sort(), ["durationMs","event","fallback","mode","route","source","status"]);
      assert.ok(Number.isSafeInteger(event.durationMs) && event.durationMs >= 0 && event.event === "worker_request" &&
        event.route === "analyze" && event.mode === mode && event.source === source && event.fallback === fallback && event.status === 200);
      return response;
    }

    if (!mixed) {
      const ack = "X-Emoji-Proxy-Verified";
      assert.equal((await check(mounted(longIP, checker), "rules", "none", "checker")).headers.get(ack), "v2");
      assert.equal((await check(direct(shortIP, checker, { [ack]: "v2" }), "rules", "none", "checker")).headers.get(ack), null);
      const closed = async pending => assert.equal((await check(pending, "rules", "configuration")).headers.get(ack), null);
      await closed(direct(shortIP, input, { "X-Emoji-Proxy-Assertion": "incomplete" }));
      await closed(mounted(longIP, input, (url, init) => through(new URL("?sample=other", url), init)));
      await closed(mounted(longIP, input, (url, init) => through(url, { ...init, body: JSON.stringify(input, null, 1) })));
      await closed(mounted("198.51.100.1, 198.51.100.2"));
      await closed(mounted(null));
      await closed(mounted(longIP, input, through, false));
      delete process.env.EMOJI_PROXY_PRIVATE_KEY;
      await closed(mounted(longIP));
      for (const unusable of ["malformed-key", wrongKey]) {
        process.env.EMOJI_PROXY_PRIVATE_KEY = unusable;
        await closed(mounted(longIP));
      }
      process.env.EMOJI_PROXY_PRIVATE_KEY = signingKey;
      delete process.env.FLY_APP_NAME;
      await closed(mounted(longIP));
      process.env.FLY_APP_NAME = "infame-portfolio";
      assert.equal(modelCalls, 0);
      assert.equal(observations.flatMap(o => o.charges).length, 0);
    }

    await safeMinute();
    await check(mounted(longIP), "model");
    await check(mixed ? direct(shortIP) : mounted(shortIP), "model");
    await check(mounted(shortIP), "model");
    await check(mixed ? direct(longIP) : mounted(longIP), "rules", "rate");
    await check(mounted(secondIP), "model");
    await check(direct(thirdIP), "rules", "budget");
    await check(mounted(thirdIP), "rules", "budget");
    assert.equal(modelCalls, 4);
    assert.deepEqual(observations.flatMap(o => o.charges), Array(7).fill(222));

    // Four accepted requests left 112 available in this same unmodified production DO class.
    const ns = await mf.getDurableObjectNamespace("ANALYSIS_BUDGET", "subject");
    const budget = ns.getByName("all-public-modes");
    assert.equal(await budget.reserve(112, 1000, "f".repeat(64)), "allowed");
    assert.equal(await budget.reserve(1, 1000, "f".repeat(64)), "budget");
    console.log((mixed ? "Mixed direct/mounted" : "Four mounted attempts") +
      ": rate and shared daily limits passed; four synthetic provider calls.");
  } finally {
    await mf.dispose();
  }
}

await scenario(false);
await scenario(true);
