// Run from the repository root with Node 24 and the project's Playwright Chromium installed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { build as bundle } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build, preview } from "vite";
import archivedCases from "../demo-modes/cases.json" with { type: "json" };
import archive from "../demo-modes/run.json" with { type: "json" };
import holdouts from "./cases.json" with { type: "json" };

const baseline = "428e75d0c37a2546a1c381873785235f3b974023";
const model = "@cf/qwen/qwen3.8-27b";
const receipts = archive.slots.filter(slot => slot.modelId === model &&
  archivedCases.some(c => c.id === slot.caseId && c.request.mode === "tone"));
const examples = [...archivedCases.filter(c => c.request.mode === "tone"), ...holdouts];
assert.equal(receipts.length, 4);
assert.equal(receipts.filter(slot => slot.finishReason === "stop").length, 3);

async function render(root, outDir, browser) {
  // Both snapshots receive identical stored provider replies through their own normal model adapter.
  const entry = `
    import app from "./src/worker.ts";
    export default { fetch(req, env, ctx) {
      const saved = req.headers.get("X-Replay-Receipt") === "1";
      const AI = { run: async (model, body) => {
        const r = await env.ARCHIVE.fetch("https://receipt.test", {
          method: "POST", body: JSON.stringify({model, ...body}),
        });
        return r.json();
      }};
      return app.fetch(req, { AI, AI_MODES: saved ? "tone" : "", AI_TONE_MODEL: ${JSON.stringify(model)},
        AI_DAILY_NEURONS: "1000", ANALYSIS_BUDGET: { getByName: () => ({ reserve: () => "allowed" }) }
      }, ctx);
    }};
  `;
  const worker = await bundle({ stdin: { resolveDir: root, contents: entry }, bundle: true, write: false,
    format: "esm", target: "es2022", external: ["cloudflare:workers"] });
  let active, responseBody, requestHash, calls = 0;
  const mf = new Miniflare(convertV4MiniflareOptions({ cf: false, handleStructuredLogs() {}, workers: [{
    name: "tone", script: worker.outputFiles[0].text, modules: true, compatibilityDate: "2026-11-18",
    serviceBindings: { ARCHIVE: async req => {
      calls++;
      requestHash = createHash("sha256").update(await req.text()).digest("hex");
      return Response.json({ choices: [{ finish_reason: active.receipt.finishReason,
        message: { content: active.receipt.content } }] });
    } },
    outboundService() { throw Error("Unexpected outbound request"); },
  }] }));
  let server, page;
  try {
    const api = await mf.getWorker("tone");
    await build({ root, logLevel: "silent", build: { outDir } });
    server = await preview({ root, logLevel: "silent", build: { outDir }, preview: { host: "127.0.0.1", port: 0 } });
    const origin = "http://127.0.0.1:" + server.httpServer.address().port;
    page = await browser.newPage();
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname !== "/api/analyze") return route.continue();
      assert.equal(request.method(), "POST");
      assert.deepEqual(request.postDataJSON(), active.request);
      const response = await api.fetch("https://replay.test/api/analyze", {
        method: "POST", body: request.postData(), headers: {
          "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.22",
          "X-Replay-Receipt": active.receipt ? "1" : "0",
        },
      });
      assert.equal(response.status, 200);
      responseBody = await response.json();
      await route.fulfill({ json: responseBody });
    });

    const rows = [];
    for (const item of examples) {
      const { id, request } = item;
      active = { request, receipt: receipts.find(r => r.caseId === id) };
      const previousCalls = calls;
      responseBody = undefined;
      requestHash = undefined;
      await page.goto(origin + "/?mode=tone");
      await page.getByLabel("Message", { exact: true }).fill(request.text);
      await page.getByRole("combobox", { name: "Audience", exact: true }).selectOption(request.audience);
      await page.getByRole("combobox", { name: "Response language", exact: true }).selectOption(request.locale);
      await page.getByRole("button", { name: "Simulate tone" }).click();
      const result = page.getByRole("region", { name: "Analysis result" });
      await result.waitFor();
      assert.equal(calls - previousCalls, active.receipt ? 1 : 0);
      assert.equal(requestHash, active.receipt?.requestHash, "Request differs from the archived request");
      assert.equal(responseBody.original, request.text);
      assert.equal(responseBody.source, active.receipt?.finishReason === "stop" ? "model" : "rules");
      assert.equal(await result.locator(".analysis-original").textContent(), request.text);
      assert.equal(await result.locator(".tool-readings").getAttribute("lang"), request.locale);
      if (responseBody.overall) {
        const local = result.getByRole("region", { name: "Overall tone" });
        assert.ok(await local.getByText("Local wording rules", { exact: true }).isVisible());
        assert.equal(await local.locator("[lang]").getAttribute("lang"), request.locale);
        const selector = result.getByRole("region", { name: "How a " + request.audience + " might read it" });
        const credit = responseBody.source === "model" ? "Model response" : "Rule-based suggestions";
        assert.ok(await selector.getByText(credit, { exact: true }).isVisible());
        if (responseBody.overall.quote !== undefined) {
          assert.equal(await local.locator("q").textContent(), responseBody.overall.quote);
        }
      }
      const text = await result.innerText();
      for (const reading of responseBody.readings) assert.ok(text.includes(reading));
      rows.push({ data: responseBody, text });
    }
    return rows;
  } finally {
    await page?.close();
    if (server) await server.close();
    await mf.dispose();
  }
}

const root = resolve(".");
const tmp = await mkdtemp(join(tmpdir(), "tone-replay-"));
let browser;
try {
  const old = join(tmp, "baseline");
  await mkdir(old);
  const files = execFileSync("git", ["archive", baseline, "src", "public", "index.html", "vite.config.ts", "package.json"],
    { maxBuffer: 24 * 1024 * 1024 });
  execFileSync("tar", ["-x", "-C", old], { input: files });
  await symlink(join(root, "node_modules"), join(old, "node_modules"), "dir");
  browser = await chromium.launch();
  const before = await render(old, join(tmp, "dist-before"), browser);
  const after = await render(root, join(tmp, "dist-after"), browser);
  const packet = examples.map(({ id, request, anchor }, i) => {
    const { overall, ...existing } = after[i].data;
    assert.deepEqual(existing, before[i].data, id + ": legacy result changed");
    assert.equal(overall.source, "rules");
    assert.ok(after[i].text.includes(overall.reading));
    if (overall.quote !== undefined) {
      assert.ok(overall.quote.length > 0 && request.text.includes(overall.quote));
      assert.ok(after[i].text.includes(overall.quote));
    }
    const pair = [before[i].text, after[i].text];
    if (i % 2) pair.reverse();
    return { id, request, anchor, A: pair[0], B: pair[1] };
  });
  console.log(JSON.stringify(packet, null, 2).replace(/[^\x20-\x7e\n]/g,
    ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0")));
} finally {
  await browser?.close();
  await rm(tmp, { recursive: true, force: true });
}
