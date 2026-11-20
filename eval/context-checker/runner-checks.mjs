import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseEmoji } from "../../src/emoji-parser.ts";
import { runEvaluation } from "./runner.mjs";

const version = fileURLToPath(new URL("./v1/", import.meta.url));
const runner = fileURLToPath(new URL("./runner.mjs", import.meta.url));
const models = ["@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"];
const fakeToken = "offline-test-token-never-send";
const answer = { readings: ["The wording may sound playful."], rewrite: "Thanks for checking." };
const smallUsage = { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110, prompt_tokens_details: { cached_tokens: 0 } };

function completion(content = JSON.stringify(answer), usage = smallUsage) {
  return Response.json({ choices: [{ message: { content } }], usage });
}

async function workspace(t) {
  const temp = await mkdtemp(join(tmpdir(), "context-checker-test-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const outDir = join(temp, "run");
  await mkdir(outDir);
  const cases = JSON.parse(await readFile(join(version, "cases.json"), "utf8")).filter(c => c.difficulty !== "control");
  const key = {};
  for (const locale of ["en", "ru"]) {
    cases.filter(c => c.locale === locale).forEach((c, i) => { key[c.id] = models[i % 2]; });
  }
  await writeAssignment(outDir, key);
  return {
    temp, outDir,
    manifest: () => readFile(join(outDir, "run.json"), "utf8").then(JSON.parse),
    run: options => runEvaluation({
      mode: "live", outDir, availableNeurons: 9500, limit: 1,
      accountId: "0".repeat(32), token: fakeToken,
      fetchImpl: () => assert.fail("Unexpected inference request"),
      ...options,
    }),
  };
}

async function writeAssignment(dir, key) {
  const text = JSON.stringify(key) + "\n";
  await writeFile(join(dir, "orientation.json"), text);
  await writeFile(join(dir, "orientation.sha256"), createHash("sha256").update(text).digest("hex") + "\n");
}

test("the live CLI requires a complete balanced assignment before creating a ledger", async t => {
  const w = await workspace(t);
  const path = join(w.outDir, "orientation.json");
  const key = JSON.parse(await readFile(path, "utf8"));
  const cli = () => promisify(execFile)(process.execPath,
    [runner, "live", "--out", w.outDir, "--available-neurons", "0"], { env: {} });
  await rm(path);
  await assert.rejects(cli(), error => /missing blind assignment/i.test(error.stderr));
  await writeAssignment(w.outDir, key);
  await rm(join(w.outDir, "orientation.sha256"));
  await assert.rejects(cli(), error => /missing blind assignment/i.test(error.stderr));
  const incomplete = { ...key };
  delete incomplete.en01;
  await writeAssignment(w.outDir, incomplete);
  await assert.rejects(cli(), error => /every scored case/i.test(error.stderr));
  await writeAssignment(w.outDir, { ...key, en01: "unknown" });
  await assert.rejects(cli(), error => /candidate ID/i.test(error.stderr));
  await writeAssignment(w.outDir, { ...key, en01: key.en02 });
  await assert.rejects(cli(), error => /six times per locale/i.test(error.stderr));
  await assert.rejects(w.manifest, { code: "ENOENT" });
});

test("resume rejects a different balanced assignment before dispatch", async t => {
  const w = await workspace(t);
  await w.run({ fetchImpl: () => completion() });
  const original = await w.manifest();
  const path = join(w.outDir, "orientation.json");
  const key = JSON.parse(await readFile(path, "utf8"));
  [key.en01, key.en02] = [key.en02, key.en01];
  await writeFile(path, JSON.stringify(key) + "\n");
  await assert.rejects(w.run({ fetchImpl: () => assert.fail("Unexpected inference request") }), /checksum/i);
  assert.deepEqual(await w.manifest(), original);
});

test("the locked corpus contains 24 distinct scored cases and two deterministic controls", async () => {
  const raw = await readFile(join(version, "cases.json"), "utf8");
  assert.doesNotMatch(raw, /[\p{Script=Cyrillic}\p{Extended_Pictographic}]/u);
  const cases = JSON.parse(raw);
  assert.equal(new Set(cases.map(c => c.id)).size, 26);
  assert.equal(new Set(cases.map(c => JSON.stringify([c.locale, c.message, c.audience, c.context]))).size, 26);
  for (const locale of ["en", "ru"]) {
    const local = cases.filter(c => c.locale === locale);
    const scored = local.filter(c => parseEmoji(c.message).length);
    assert.equal(scored.length, 12);
    assert.equal(local.length - scored.length, 1);
    assert.deepEqual(new Set(scored.map(c => c.difficulty)), new Set(["ordinary", "hard"]));
    assert.ok(scored.every(c => typeof c.expected === "string" && c.expected.trim()));
    assert.ok(scored.every(c => /\p{Script=Cyrillic}/u.test(c.message) === (locale === "ru")));
  }
  assert.ok(cases.some(c => /okay/i.test(c.message) && c.message.includes(String.fromCodePoint(0x1f642))));
});

test("CLI dry-run works without credentials; programmatic dry-run makes no calls or checkpoint", async t => {
  const { stdout } = await promisify(execFile)(process.execPath, [runner, "dry-run"], { env: {} });
  assert.ok(stdout.trim().length > 0);
  const w = await workspace(t);
  let requests = 0;
  const plan = await w.run({ mode: "dry-run", token: undefined, accountId: undefined,
    fetchImpl: () => { requests++; throw new Error("Dry run called fetch"); } });
  assert.equal(requests, 0);
  assert.equal(plan.slots.length, 48);
  assert.ok(plan.slots.every(s => s.status === "pending"));
  assert.equal(plan.controls.length, 2);
  assert.ok(plan.controls.every(c => c.status === "no_emoji"));
  await assert.rejects(w.manifest, { code: "ENOENT" });
});

test("both candidates receive the same context and contract without the scoring anchors or control messages", async t => {
  const w = await workspace(t);
  const calls = [];
  const run = await w.run({ limit: 48, fetchImpl: async (_url, init) => {
    calls.push(JSON.parse(init.body));
    return completion();
  } });
  const cases = JSON.parse(await readFile(join(version, "cases.json"), "utf8"));
  const scored = cases.filter(c => parseEmoji(c.message).length);
  assert.equal(calls.length, 48);
  assert.ok(run.slots.every(s => s.status === "ok"));
  assert.ok(!JSON.stringify(await w.manifest()).includes(fakeToken));
  const prompt = (await readFile(join(version, "prompt.txt"), "utf8")).trim();
  const seen = new Set();
  for (const request of calls) {
    assert.deepEqual(request.messages.map(m => m.role), ["system", "user"]);
    assert.equal(request.messages[0].content.trim(), prompt);
    const input = JSON.parse(request.messages[1].content);
    assert.deepEqual(Object.keys(input).sort(), ["audience", "context", "locale", "message"]);
    const match = scored.find(c => Object.keys(input).every(k => input[k] === c[k]));
    assert.ok(match, "Request must match one scored case, without changing its context");
    seen.add(JSON.stringify([request.model, match.id]));
  }
  assert.deepEqual(seen, new Set(models.flatMap(m => scored.map(c => JSON.stringify([m, c.id])))));
  for (let i = 0; i < calls.length; i += 2) {
    const { model: first, ...left } = calls[i];
    const { model: second, ...right } = calls[i + 1];
    assert.notEqual(first, second);
    assert.deepEqual(left, right);
  }
});

test("a slot is reserved before dispatch, and resume leaves its recorded response intact", async t => {
  const w = await workspace(t);
  let snapshot;
  const first = await w.run({ fetchImpl: async () => {
    snapshot = await w.manifest();
    return completion();
  } });
  assert.equal(snapshot.slots.filter(s => s.status === "in_flight").length, 1);
  assert.ok(snapshot.slots.find(s => s.status === "in_flight").reservedNeurons > 0);
  const prior = first.slots.find(s => s.status === "ok");
  assert.ok(prior);
  let calls = 0;
  const resumed = await w.run({ fetchImpl: async () => { calls++; return completion(); } });
  assert.equal(calls, 1);
  assert.deepEqual(resumed.slots.find(s => s.caseId === prior.caseId && s.modelId === prior.modelId), prior);
  assert.equal(resumed.slots.filter(s => s.status === "ok").length, 2);
  assert.equal(resumed.slots.filter(s => s.status === "pending").length, 46);
});

test("a competing invocation cannot dispatch while a request is in flight; crash recovery skips that request", async t => {
  const w = await workspace(t);
  let checkpoint;
  let competingCalls = 0;
  const finished = await w.run({ fetchImpl: async () => {
    checkpoint = await w.manifest();
    await assert.rejects(w.run({ fetchImpl: () => { competingCalls++; return completion(); } }), /locked/i);
    return completion();
  } });
  assert.equal(competingCalls, 0);
  assert.equal(finished.slots[0].status, "ok");
  assert.equal(checkpoint.slots[0].status, "in_flight");
  // Recover the last durable state before the provider replied, as after a lost process.
  await writeFile(join(w.outDir, "run.json"), JSON.stringify(checkpoint));
  const resumed = await w.run({ fetchImpl: () => completion() });
  assert.deepEqual(resumed.slots[0], checkpoint.slots[0]);
  assert.equal(resumed.slots[1].status, "ok");
});

for (const [name, content] of [
  ["truncated JSON", '{"readings":'],
  ["blank reading", JSON.stringify({ ...answer, readings: ["  "] })],
  ["four readings", JSON.stringify({ ...answer, readings: ["a", "b", "c", "d"] })],
  ["missing rewrite", JSON.stringify({ readings: ["A reading"] })],
  ["unexpected field", JSON.stringify({ ...answer, certainty: 1 })],
]) {
  test(`schema validation keeps ${name} out of valid pairs`, async t => {
    const w = await workspace(t);
    let calls = 0;
    const run = await w.run({ limit: 2, fetchImpl: async () => {
      calls++;
      return calls === 1 ? completion(content) : completion();
    } });
    assert.equal(calls, 2);
    assert.deepEqual(run.slots.slice(0, 2).map(s => s.status), ["invalid", "ok"]);
    assert.equal(run.slots[0].caseId, run.slots[1].caseId);
    assert.equal(run.slots[0].content, content);
  });
}

for (const [name, status, outcome] of [
  ["connection failure", "network_error", () => { throw new TypeError("Synthetic offline failure"); }],
  ["rate limit", "http_error", () => Response.json({ error: "Limit reached" }, { status: 429 })],
  ["authentication failure", "http_error", () => Response.json({ error: fakeToken }, { status: 401 })],
]) {
  test(`${name} stops further calls and leaves the attempted slot terminal`, async t => {
    const w = await workspace(t);
    let calls = 0;
    const first = await w.run({ limit: 48, fetchImpl: async () => { calls++; return outcome(); } });
    assert.equal(calls, 1);
    const failed = first.slots[0];
    assert.equal(failed.status, status);
    assert.equal(failed.usage, null);
    assert.equal(first.slots.filter(s => s.status === "pending").length, 47);
    assert.ok(!JSON.stringify(await w.manifest()).includes(fakeToken));
    const next = await w.run({ fetchImpl: async () => completion() });
    assert.deepEqual(next.slots[0], failed);
    assert.equal(next.slots[1].status, "ok");
  });
}

test("the runner aborts a stalled request at its deadline and leaves its usage unknown", async t => {
  const w = await workspace(t);
  const versionDir = join(w.temp, "deadline-version");
  await cp(version, versionDir, { recursive: true });
  const path = join(versionDir, "settings.json");
  const settings = JSON.parse(await readFile(path, "utf8"));
  await writeFile(path, JSON.stringify({ ...settings, timeoutMs: 20 }));
  let calls = 0;
  const run = await w.run({ versionDir, limit: 48, fetchImpl: (_url, { signal }) => {
    calls++;
    return new Promise((_, reject) => {
      const watchdog = setTimeout(() => reject(new Error("Runner did not cancel the request")), 2000);
      signal.addEventListener("abort", () => {
        clearTimeout(watchdog);
        reject(signal.reason);
      }, { once: true });
    });
  } });
  assert.equal(calls, 1);
  assert.equal(run.slots[0].status, "timeout");
  assert.equal(run.slots[0].usage, null);
  assert.ok(run.slots[0].reservedNeurons > 0);
  assert.equal(run.slots.filter(s => s.status === "pending").length, 47);
});

test("missing and partial usage stay unknown", async t => {
  const w = await workspace(t);
  let calls = 0;
  const run = await w.run({ limit: 2, fetchImpl: async () =>
    completion(JSON.stringify(answer), calls++ === 0 ? null : { prompt_tokens: 37, completion_tokens: -1 }) });
  assert.equal(run.slots[0].usage, null);
  const partial = run.slots[1].usage;
  assert.equal(partial.prompt_tokens, 37);
  assert.equal(partial.completion_tokens, null);
  assert.equal(partial.cached_tokens, null);
  assert.equal(partial.total_tokens, null);
});

test("an insufficient allowance never dispatches or consumes an attempt", async t => {
  for (const availableNeurons of [0, 1]) {
    const w = await workspace(t);
    let calls = 0;
    const run = await w.run({ availableNeurons, fetchImpl: () => { calls++; return completion(); } });
    assert.equal(calls, 0);
    assert.ok(run.slots.every(s => s.status === "pending"));
  }
});

test("missing live authorization or an invalid allowance cannot start inference", async t => {
  const w = await workspace(t);
  let calls = 0;
  for (const invalid of [
    { availableNeurons: undefined }, { availableNeurons: -1 }, { availableNeurons: 10001 },
    { accountId: "" }, { token: "" },
  ]) {
    await assert.rejects(w.run({ ...invalid, fetchImpl: () => { calls++; return completion(); } }));
  }
  assert.equal(calls, 0);
});

test("unknown charges keep the full reservation, including after resuming with a larger stated allowance", async t => {
  const probe = await workspace(t);
  const measured = await probe.run({ fetchImpl: () => completion() });
  const ceiling = measured.slots[0].reservedNeurons;
  const w = await workspace(t);
  let calls = 0;
  const run = await w.run({ limit: 48, availableNeurons: ceiling, fetchImpl: () => {
    calls++;
    return completion(JSON.stringify(answer), { prompt_tokens: 2 });
  } });
  assert.equal(calls, 1);
  assert.equal(run.stopReason, "budget");
  const resumed = await w.run({ availableNeurons: 9500, fetchImpl: () => { calls++; return completion(); } });
  assert.equal(calls, 1);
  assert.equal(resumed.stopReason, "budget");
  assert.equal(resumed.slots.filter(s => s.status === "pending").length, 47);
});

test("a changed prompt cannot be mixed into an existing run", async t => {
  const w = await workspace(t);
  const versionDir = join(w.temp, "v1");
  await cp(version, versionDir, { recursive: true });
  await w.run({ versionDir, fetchImpl: async () => completion() });
  const before = await w.manifest();
  await appendFile(join(versionDir, "prompt.txt"), "\nChanged instructions.\n");
  let calls = 0;
  await assert.rejects(w.run({ versionDir, fetchImpl: () => { calls++; return completion(); } }));
  assert.equal(calls, 0);
  assert.deepEqual(await w.manifest(), before);
});
