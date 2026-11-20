import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const source = dirname(fileURLToPath(import.meta.url));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "demo-grades-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "eval", "demo-modes");
  await mkdir(dir, { recursive: true });
  const manifest = await readFile(join(source, "design.json"));
  const design = JSON.parse(manifest);
  for (const path of [...Object.keys(design.fingerprints), "compare.mjs", "design.json"]) {
    await mkdir(dirname(resolve(dir, path)), { recursive: true });
    await cp(resolve(source, path), resolve(dir, path));
  }
  const grades = [];
  const slots = design.slots.map(slot => {
    if (!slot.caseId.startsWith("t") || !slot.modelId.includes("qwen")) return { ...slot, status: "pending" };
    const content = JSON.stringify({ readings: ["A possible reading."] });
    const id = digest(JSON.stringify([slot.caseId, slot.modelId, content])).slice(0, 16);
    grades.push({ id, pass: true, materialError: false, note: "Synthetic fixture" });
    return { ...slot, httpStatus: 200, finishReason: "stop", content, latencyMs: 10, status: "received" };
  });
  await writeFile(join(dir, "run.json"), JSON.stringify({ planSha256: digest(manifest), slots }));
  await writeFile(join(dir, "grades.json"), JSON.stringify(grades));
  return { dir, run: arg => spawnSync(process.execPath, [join(dir, "compare.mjs"), arg], { encoding: "utf8" }) };
}

test("four passing answers cannot qualify a candidate in a partially observed block", async t => {
  const { run } = await fixture(t);
  const result = run("summary");
  assert.equal(result.status, 0, result.stderr);
  const rows = JSON.parse(result.stdout);
  assert.equal(rows.find(r => r.mode === "tone" && r.model.includes("qwen")).pass, 4);
  assert.ok(rows.every(r => r.eligible === false));
});

test("edited anchors cannot enter the grading packet after registration", async t => {
  const { dir, run } = await fixture(t);
  const path = join(dir, "cases.json");
  const cases = JSON.parse(await readFile(path));
  cases[0].anchor = "Changed after seeing output.";
  await writeFile(path, JSON.stringify(cases));
  const result = run("packet");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Frozen input differs/);
});
