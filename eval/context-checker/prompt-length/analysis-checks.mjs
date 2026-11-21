import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runDiagnostic } from "./runner.mjs";

const exec = promisify(execFile);
const here = fileURLToPath(new URL("./", import.meta.url));
const startedAt = "2030-01-09T12:00:00.000Z";

async function study(t) {
  const root = await mkdtemp(join(tmpdir(), "prompt-length-analysis-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "prompt-length");
  const v1 = join(root, "v1");
  await Promise.all([mkdir(dir), mkdir(v1)]);
  for (const name of ["cases.json", "design.json", "protocol.md", "runner.mjs", "analyze.mjs"]) {
    await copyFile(join(here, name), join(dir, name));
  }
  for (const name of ["settings.json", "prompt.txt"]) await copyFile(join(here, "../v1", name), join(v1, name));
  const run = await runDiagnostic({ mode: "plan", dir, fetchImpl: () => assert.fail("Unexpected network") });
  const models = run.settings.models.map(m => m.id);
  const slot = (index, caseId, variant) =>
    run.slots.find(s => s.modelId === models[index] && s.caseId === caseId && s.variant === variant);
  const save = (name, data) => writeFile(join(dir, name), JSON.stringify(data));
  async function analyze(command) {
    const { stdout } = await exec(process.execPath, [join(dir, "analyze.mjs"), command]);
    return JSON.parse(stdout);
  }
  async function publishFixture(issues = () => []) {
    await save("run.json", run);
    const ratings = run.slots.filter(s => s.status === "ok").map(s => {
      const receipt = JSON.stringify([s.caseId, s.modelId, s.variant, s.content]);
      const id = createHash("sha256").update(receipt).digest("hex").slice(0, 16);
      return { id, issues: issues(s), note: "Synthetic judgment for the supplied test." };
    });
    await save("ratings.json", ratings);
    return ratings;
  }
  return { run, slot, dir, models, save, analyze, publishFixture };
}

function valid(slot, latencyMs = 10) {
  // Both readings have two graphemes and three UTF-16 units. Their code-point counts are 3 and 2.
  const reading = slot.variant === "current" ? "e\u0301A" : String.fromCodePoint(0x1f6d9) + "B";
  Object.assign(slot, { status: "ok", content: JSON.stringify({ readings: [reading], rewrite: "X" }),
    httpStatus: 200, latencyMs, startedAt, finishReason: "stop" });
}

function truncated(slot, latencyMs = 100) {
  Object.assign(slot, { status: "invalid", content: "", httpStatus: 200, latencyMs, startedAt, finishReason: "length" });
}

test("partial observations distinguish within-model paired transitions, HTTP receipts and unknown counters", async t => {
  const w = await study(t);
  valid(w.slot(0, "en1", "current"));
  valid(w.slot(0, "en1", "concise"));
  const cutoff = w.slot(0, "en3", "current");
  truncated(cutoff, 60000);
  cutoff.usage = { prompt_tokens: 100, completion_tokens: 640, cached_tokens: 40, reasoning_tokens: null };
  valid(w.slot(0, "en3", "concise"));
  valid(w.slot(0, "en4", "current"), 1000);
  Object.assign(w.slot(0, "en4", "concise"), { status: "timeout", startedAt, latencyMs: 60000 });
  valid(w.slot(0, "ru1", "current"), 60001);
  truncated(w.slot(0, "ru1", "concise"));
  Object.assign(w.slot(0, "ru4", "current"), { status: "in_flight", startedAt });
  valid(w.slot(0, "ru4", "concise"));
  truncated(w.slot(1, "en1", "current"));
  truncated(w.slot(1, "en1", "concise"));
  await w.publishFixture();

  const result = await w.analyze("summary");
  const [first, second] = result.models;
  assert.deepEqual(first.transitions, { gain: ["en3"], loss: ["en4"], retained: ["en1"], neither: ["ru1"],
    unknown: ["en2", "ru2", "ru3", "ru4"] });
  assert.deepEqual(first.hardGains, ["en3"]);
  assert.equal(first.matchedValid, 1);
  assert.equal(first.medianLengthDelta, -1);
  assert.equal(first.decision, "inconclusive");
  assert.deepEqual(second.transitions.neither, ["en1"]);
  assert.equal(second.transitions.unknown.length, 7);
  assert.deepEqual(second.transitions.gain, []);
  assert.equal(second.medianLengthDelta, null);
  assert.equal(result.adoptShared, false);

  const { current, concise } = first.byPrompt;
  assert.equal(current.planned, 8);
  assert.equal(current.attempted, 5);
  assert.equal(current.onTimeHTTP200, 3);
  assert.equal(current.onTimeStop, 2);
  assert.equal(current.schemaValid, 3);
  assert.equal(current.meaningPreserved, 2);
  assert.equal(current.measured, 4);
  assert.equal(current.medianMs, 30500);
  assert.equal(current.p95Ms, 60001);
  assert.deepEqual(current.usage.prompt_tokens, { receipts: 1, sum: 100 });
  assert.deepEqual(current.usage.reasoning_tokens, { receipts: 0, sum: null });
  assert.equal(current.pricedReceipts, 1);
  assert.ok(Math.abs(current.estimatedUsd - (60 * .45 + 40 * .05 + 640 * 3.2) / 1e6) < 1e-12);
  assert.equal(concise.p95Ms, 60000);
  assert.equal(concise.pricedReceipts, 0);
  assert.equal(concise.estimatedUsd, null);
});

test("one new promise or dropped condition vetoes an otherwise adoptable prompt even with an invalid counterpart", async t => {
  const w = await study(t);
  for (const s of w.run.slots) valid(s);
  for (let index = 0; index < 2; index++) {
    truncated(w.slot(index, "en3", "current"));
    truncated(w.slot(index, "ru1", "current"));
  }
  await w.publishFixture();
  const baseline = await w.analyze("summary");
  assert.equal(baseline.adoptShared, true);
  for (const m of baseline.models) {
    assert.equal(m.decision, "adopt concise");
    assert.deepEqual(m.hardGains, ["en3"]);
    assert.equal(m.medianLengthDelta, -1);
  }
  for (const issue of ["new_promise", "lost_condition"]) {
    await w.publishFixture(s => s.modelId === w.models[0] && s.caseId === "ru1" && s.variant === "concise" ? [issue] : []);
    const result = await w.analyze("summary");
    const [affected, other] = result.models;
    assert.deepEqual(affected.critical, ["ru1"]);
    assert.deepEqual(affected.transitions.loss, []);
    assert.deepEqual(affected.hardGains, ["en3"]);
    assert.equal(affected.medianLengthDelta, -1);
    assert.equal(affected.decision, "retain current");
    assert.deepEqual(other, baseline.models[1]);
    assert.equal(result.adoptShared, false);
  }
});

test("blind packets expose only anchors and valid answers, and reject changed preregistered anchors", async t => {
  const w = await study(t);
  valid(w.slot(0, "en1", "current"));
  valid(w.slot(0, "ru4", "concise"));
  truncated(w.slot(1, "ru1", "current"));
  const ratings = await w.publishFixture();
  const packet = await w.analyze("packet");
  assert.deepEqual(packet.map(r => r.id), ratings.map(r => r.id).sort());
  for (const row of packet) {
    assert.deepEqual(Object.keys(row).sort(), [
      "ambiguities", "answer", "audience", "commitments", "context", "facts", "id", "locale", "message",
    ]);
  }
  await w.save("ratings.json", ratings.slice(1));
  await assert.rejects(w.analyze("summary"), /Rating coverage differs/);
  const cases = JSON.parse(await readFile(join(w.dir, "cases.json"), "utf8"));
  cases[0].commitments = "An anchor changed after collection.";
  await w.save("cases.json", cases);
  await assert.rejects(w.analyze("packet"), /study files differ/i);
});
