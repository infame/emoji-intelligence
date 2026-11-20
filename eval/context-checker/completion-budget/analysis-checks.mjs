import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("offline analysis distinguishes missing usage, timeout, unknown delivery and a material rewrite error", async t => {
  const root = await mkdtemp(join(tmpdir(), "completion-analysis-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const experiment = join(root, "diagnostic");
  await mkdir(experiment);
  await mkdir(join(root, "v1"));
  for (const path of ["analyze.mjs", "design.json", "../v1/cases.json", "../v1/settings.json"]) {
    await copyFile(new URL(path, import.meta.url), join(experiment, path));
  }
  const read = async path => JSON.parse(await readFile(join(experiment, path), "utf8"));
  const save = (name, data) => writeFile(join(experiment, name), JSON.stringify(data));
  const run = command => JSON.parse(execFileSync(process.execPath, [join(experiment, "analyze.mjs"), command]));
  const design = await read("design.json"), settings = await read("../v1/settings.json");
  const slots = design.order.map(({ caseId, modelIndex, cap }) => ({
    caseId, modelId: settings.models[modelIndex].id, cap, status: "pending", startedAt: null,
    content: null, usage: null, finishReason: null, latencyMs: null,
  }));
  const [first, second, third, fourth] = slots;
  Object.assign(first, { status: "timeout", startedAt: "2026-11-20T10:00:00Z", latencyMs: 60004 });
  Object.assign(second, { status: "in_flight", startedAt: "2026-11-20T10:01:00Z" });
  for (const slot of [third, fourth]) {
    Object.assign(slot, { status: "ok", startedAt: "2026-11-20T10:02:00Z", finishReason: "stop", latencyMs: 900,
      content: JSON.stringify({ readings: ["Possible acknowledgment."], rewrite: slot === third ? "Agreed." : "Okay." }) });
  }
  third.usage = { prompt_tokens: 150, completion_tokens: null, reasoning_tokens: 0 };
  await save("run.json", { slots });
  const packet = run("packet");
  assert.equal(packet.length, 2);
  assert.ok(packet.every(row => !Object.hasOwn(row, "modelId") && !Object.hasOwn(row, "cap")));
  await save("ratings.json", packet.map(({ answerId, answer }) => ({ answerId,
    unsupportedCertainty: false, ungroundedReading: false, changedFacts: answer.rewrite === "Agreed.", note: "Synthetic screen." })));
  const { pairs, metrics, decision } = run("summary");
  assert.equal(decision, "inconclusive");
  assert.deepEqual([pairs[0].low.observed, pairs[0].high.complete, pairs[0].high.usable], [false, true, false]);
  assert.equal(metrics[0].attempted, 1);
  assert.deepEqual(metrics[0].usage.prompt_tokens, { reported: 0, sum: null });
  assert.equal(metrics[0].p95Ms, 60004);
  assert.equal(metrics[1].estimatedUsd, null);
  assert.deepEqual(metrics[1].usage.prompt_tokens, { reported: 1, sum: 150 });
  assert.deepEqual(metrics[1].usage.reasoning_tokens, { reported: 1, sum: 0 });
});
