import assert from "node:assert/strict";
import { appendFile, copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runEvaluation } from "../inference.mjs";
import { runDiagnostic } from "./runner.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const json = async path => JSON.parse(await readFile(path, "utf8"));
const fakeAccount = "a".repeat(32);
const fakeToken = "offline-diagnostic-token";
const secretMarker = "PRIVATE_SYNTHETIC_PROVIDER_METADATA";
const answer = JSON.stringify({ readings: ["It may be playful."], rewrite: "Thanks for checking." });
const modelIds = (await json(join(here, "../v1/settings.json"))).models.map(model => model.id);

function analytics(totalNeurons) {
  return Response.json({ data: { viewer: { accounts: [
    { aiInferenceAdaptiveGroups: [{ sum: { totalNeurons } }] },
  ] } } });
}

function completion(content = answer, finishReason = "stop") {
  return Response.json({
    choices: [{ finish_reason: finishReason, message: {
      content, reasoning_content: secretMarker, reasoning: secretMarker,
      reasoning_details: [{ text: secretMarker }],
    } }],
    usage: { prompt_tokens: 100, completion_tokens: 25, total_tokens: 125,
      completion_tokens_details: { reasoning_tokens: 17, note: secretMarker } },
    diagnostics: secretMarker,
  });
}

async function workspace(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 10, 20, 12) });
  const dir = await mkdtemp(join(tmpdir(), "completion-budget-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const name of ["design.json", "protocol.md"]) await copyFile(join(here, name), join(dir, name));
  return {
    dir,
    read: () => json(join(dir, "run.json")),
    run: (fetchImpl, options = {}) => runDiagnostic({
      mode: "live", dir, accountId: fakeAccount, token: fakeToken, fetchImpl, ...options,
    }),
  };
}

function fakeCloudflare({ meter = () => analytics(0), generate = () => completion() } = {}) {
  const events = [];
  const fetch = async (url, init) => {
    const path = new URL(url).pathname;
    assert.equal(init.method, "POST");
    if (path === "/client/v4/graphql") {
      const request = JSON.parse(init.body);
      events.push("meter");
      return meter(request);
    }
    assert.equal(path, `/client/v4/accounts/${fakeAccount}/ai/v1/chat/completions`);
    events.push("inference");
    return generate(JSON.parse(init.body), init);
  };
  return { fetch, events };
}

test("only offline inspection accepts the exact historical ledger and matching inputs", async t => {
  const w = await workspace(t);
  const path = join(w.dir, "run.json");
  await copyFile(join(here, "run.json"), path);
  const recorded = await w.read();
  const plan = () => runDiagnostic({ mode: "plan", dir: w.dir });
  const mismatch = /Frozen diagnostic inputs or settings differ/;
  assert.deepEqual(await plan(), recorded);
  const transport = fakeCloudflare();
  await assert.rejects(w.run(transport.fetch), mismatch);
  assert.deepEqual(transport.events, []);

  for (const status of ["pending", "in_flight"]) {
    const incomplete = structuredClone(recorded);
    incomplete.slots[0].status = status;
    await writeFile(path, JSON.stringify(incomplete));
    await assert.rejects(plan(), mismatch);
  }
  await writeFile(path, JSON.stringify({ ...recorded, fingerprints: { ...recorded.fingerprints, collector: "0".repeat(64) } }));
  await assert.rejects(plan(), mismatch);

  await copyFile(join(here, "run.json"), path);
  await appendFile(join(w.dir, "design.json"), "\n");
  await assert.rejects(plan(), mismatch);
});

test("one further source comment invalidates offline inspection of the completed run", async t => {
  const w = await workspace(t);
  const dir = join(w.dir, "diagnostic");
  await mkdir(dir);
  await cp(join(here, "../v1"), join(w.dir, "v1"), { recursive: true });
  for (const name of ["runner.mjs", "offline-audit.json", "run.json", "protocol.md", "design.json"]) {
    await copyFile(join(here, name), join(dir, name));
  }
  const source = join(dir, "runner.mjs");
  const collector = await import(pathToFileURL(source).href);
  assert.equal((await collector.runDiagnostic()).slots.filter(s => s.status === "ok").length, 17);
  await appendFile(source, "\n// Unrecognized source revision.\n");
  await assert.rejects(collector.runDiagnostic(), /Frozen diagnostic inputs or settings differ/);
});

test("the frozen sample covers all three v1 strata in both locales and a balanced 24-cell order", async t => {
  const w = await workspace(t);
  const { slots, projectedNeurons, dailyCeiling } = await w.run(() => assert.fail("Plan must stay offline"), { mode: "plan" });
  assert.equal(dailyCeiling, 9000);
  assert.equal(projectedNeurons, 4459);
  await assert.rejects(w.read, { code: "ENOENT" });
  const cases = await json(join(here, "../v1/cases.json"));
  const old = await json(join(here, "../results/v1/run.json"));
  const design = await json(join(w.dir, "design.json"));
  assert.equal(new Set(design.caseIds).size, 6);
  assert.ok(design.caseIds.includes("en01"));
  assert.ok(slots.every(s => s.status === "pending"));
  assert.deepEqual(slots.map(({ caseId, modelId, cap }) => [caseId, modelId, cap]),
    design.order.map(({ caseId, modelIndex, cap }) => [caseId, modelIds[modelIndex], cap]));
  const cartesian = design.caseIds.flatMap(id => modelIds.flatMap(model => [640, 1280].map(cap => [id, model, cap])));
  assert.deepEqual(slots.map(s => JSON.stringify([s.caseId, s.modelId, s.cap])).sort(), cartesian.map(c => JSON.stringify(c)).sort());
  for (const model of modelIds) {
    assert.equal(design.caseIds.filter(id => slots.find(s => s.caseId === id && s.modelId === model).cap === 640).length, 3);
    assert.equal(design.caseIds.filter(id => slots.find(s => s.caseId === id).modelId === model).length, 3);
  }
  for (const locale of ["en", "ru"]) {
    const localCases = cases.filter(c => c.locale === locale && design.caseIds.includes(c.id));
    assert.equal(localCases.length, 3);
    const strata = localCases.map(c => {
      const pair = old.slots.filter(s => s.caseId === c.id);
      const lengthFailures = pair.filter(s => s.status === "invalid" && s.finishReason === "length").length;
      assert.equal(pair.filter(s => s.status === "ok").length + lengthFailures, 2);
      return `${c.difficulty}:${lengthFailures}`;
    });
    assert.deepEqual(strata.sort(), ["hard:1", "hard:2", "ordinary:0"]);
  }
});

test("both contemporary arms send v1's actual wire request with only the completion cap changed", async t => {
  const w = await workspace(t);
  const byInput = new Map();
  const key = body => JSON.stringify([body.model, body.messages]);
  // Execute the original inference adapter against a fake response, without opening its evidence directory.
  const original = await runEvaluation({
    mode: "live", outDir: join(w.dir, "scratch-v1"), availableNeurons: 9500, accountId: fakeAccount, token: fakeToken,
    fetchImpl: async (_url, init) => {
      const wire = JSON.parse(init.body);
      byInput.set(key(wire), wire);
      return completion();
    },
  });
  assert.equal(original.slots.filter(s => s.status === "ok").length, 48);
  const wires = [];
  const api = fakeCloudflare({ generate(body, init) {
    assert.ok(init.signal instanceof AbortSignal);
    wires.push(body);
    return completion();
  } });
  const result = await w.run(api.fetch);
  assert.deepEqual(api.events, Array.from({ length: 24 }, () => ["meter", "inference"]).flat());
  assert.equal(wires.length, 24);
  assert.ok(result.slots.every(s => s.status === "ok"));
  for (const [i, wire] of wires.entries()) {
    const reference = byInput.get(key(wire));
    assert.ok(reference, "The model and both messages must exactly match a v1 request");
    assert.equal(wire.max_completion_tokens, result.slots[i].cap);
    assert.deepEqual({ ...wire, max_completion_tokens: 640 }, reference);
  }
  assert.ok(result.slots.every(s => s.content === answer));
  assert.ok(result.slots.every(s => s.usage.reasoning_tokens === 17));
  const stored = await readFile(join(w.dir, "run.json"), "utf8");
  for (const needle of [secretMarker, fakeToken, fakeAccount]) assert.ok(!stored.includes(needle));
});

test("the collector checks account-wide headroom before dispatch and refuses a later spike", async t => {
  const w = await workspace(t);
  let generated = 0;
  const api = fakeCloudflare({
    meter: () => analytics(generated === 0 ? 0 : 9999),
    generate: () => { generated++; return completion(); },
  });
  const state = await w.run(api.fetch);
  assert.equal(generated, 1);
  assert.equal(state.slots.filter(s => s.status === "ok").length, 1);
  assert.equal(state.slots.filter(s => s.status === "pending").length, 23);
  assert.ok(api.events.indexOf("meter") < api.events.indexOf("inference"));
  assert.equal(api.events.at(-1), "meter");
  const again = await w.run(api.fetch);
  assert.equal(generated, 1);
  assert.deepEqual(again.slots, state.slots);
});

test("a terminal timeout has unknown content and usage; resume never retries that cell", async t => {
  const w = await workspace(t);
  const deadlines = new WeakMap();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", ms => {
    const signal = timeout(ms === 60000 ? 5 : ms);
    deadlines.set(signal, ms);
    return signal;
  });
  let inferenceDeadline;
  const api = fakeCloudflare({ generate(_body, { signal }) {
    inferenceDeadline = deadlines.get(signal);
    return new Promise((_, reject) => {
      const watchdog = setTimeout(() => reject(new Error("No deadline fired")), 500);
      signal.addEventListener("abort", () => {
        clearTimeout(watchdog);
        reject(signal.reason);
      }, { once: true });
    });
  } });
  const partial = await w.run(api.fetch, { limit: 1 });
  assert.equal(inferenceDeadline, 60000);
  const [failed] = partial.slots;
  assert.equal(failed.status, "timeout");
  assert.equal(failed.content, null);
  assert.equal(failed.usage, null);
  assert.ok(failed.reservedNeurons > 0);
  assert.equal(partial.slots.filter(s => s.status === "pending").length, 23);
  assert.ok(partial.slots.slice(1).every(s => s.latencyMs === null && s.usage === null && s.content === null));
  const retry = fakeCloudflare();
  const next = await w.run(retry.fetch, { limit: 1 });
  assert.equal(retry.events.filter(x => x === "inference").length, 1);
  assert.deepEqual(next.slots[0], failed);
  assert.equal(next.slots[1].status, "ok");
});

test("a partially answered or unavailable analytics query leaves every cell pending; an empty valid group permits dispatch", async t => {
  const w = await workspace(t);
  const account = { aiInferenceAdaptiveGroups: [] };
  const data = { viewer: { accounts: [account] } };
  for (const payload of [
    { data, errors: [{ message: "partial result" }] },
    { data: { viewer: { accounts: [] } } },
    { data: { viewer: { accounts: [{ aiInferenceAdaptiveGroups: [{ sum: { totalNeurons: null } }] }] } } },
  ]) {
    const api = fakeCloudflare({ meter: () => Response.json(payload) });
    const result = await w.run(api.fetch, { limit: 1 });
    assert.equal(result.stopReason, "analytics_unavailable");
    assert.deepEqual(api.events, ["meter"]);
    assert.equal((await w.read()).slots.filter(s => s.status === "pending").length, 24);
  }
  const api = fakeCloudflare({ meter: () => Response.json({ data }) });
  const result = await w.run(api.fetch, { limit: 1 });
  assert.deepEqual(api.events, ["meter", "inference"]);
  assert.equal(result.slots[0].accountNeuronsBefore, 0);
  assert.equal(result.slots[0].status, "ok");
});

test("a falling analytics snapshot cannot replenish a reservation with unknown usage on resume", async t => {
  const w = await workspace(t);
  const probe = await w.run(fakeCloudflare({ meter: () => analytics(9000) }).fetch);
  const available = probe.lastCheck.nextReservation;
  const prior = fakeCloudflare({
    meter: () => analytics(9000 - available),
    generate: () => Response.json({ choices: [{ message: { content: answer } }] }),
  });
  const first = await w.run(prior.fetch, { limit: 1 });
  assert.equal(first.slots[0].status, "ok");
  assert.equal(first.slots[0].usage, null);
  assert.equal(first.slots[0].reservedNeurons, available);
  const stale = fakeCloudflare({ meter: () => analytics(0) });
  const next = await w.run(stale.fetch);
  assert.deepEqual(stale.events, ["meter"]);
  assert.equal(next.stopReason, "budget");
  assert.deepEqual(next.slots, first.slots);
});

test("a newer snapshot can be unrelated spend and must leave room for every local charge", async t => {
  const w = await workspace(t);
  const first = fakeCloudflare({
    meter: () => analytics(8600),
    generate: () => Response.json({
      choices: [{ message: { content: answer } }],
      usage: { prompt_tokens: 100, completion_tokens: 640, total_tokens: 740 },
    }),
  });
  const before = await w.run(first.fetch, { limit: 1 });
  assert.equal(before.slots[0].status, "ok");
  // This new 200-neuron increase may come entirely from another account consumer.
  const later = fakeCloudflare({ meter: () => analytics(8800) });
  const after = await w.run(later.fetch, { limit: 1 });
  assert.deepEqual(later.events, ["meter"]);
  assert.equal(after.stopReason, "budget");
  assert.equal(after.lastCheck.nextReservation, 29);
  assert.ok(after.lastCheck.accountFloor >= 8800 + 191);
  assert.deepEqual(after.slots, before.slots);
});

test("a receipt with partial counters and no visible answer cannot supply hidden text or invented totals", async t => {
  const w = await workspace(t);
  const api = fakeCloudflare({ generate: () => Response.json({
    choices: [{ finish_reason: "length", message: { reasoning_content: secretMarker } }],
    usage: { completion_tokens_details: { reasoning_tokens: 7 }, total_tokens: -1 },
  }) });
  const [slot] = (await w.run(api.fetch, { limit: 1 })).slots;
  assert.equal(slot.status, "invalid");
  assert.equal(slot.content, null);
  assert.equal(slot.finishReason, "length");
  assert.deepEqual(slot.usage, { prompt_tokens: null, completion_tokens: null, total_tokens: null,
    cached_tokens: null, reasoning_tokens: 7 });
  assert.ok(!(await readFile(join(w.dir, "run.json"), "utf8")).includes(secretMarker));
});

test("schema-invalid visible output remains inspectable and cannot turn into a fresh draw on resume", async t => {
  const w = await workspace(t);
  const truncated = '{"readings":["One poss';
  const api = fakeCloudflare({ generate: () => completion(truncated, "length") });
  const before = await w.run(api.fetch, { limit: 1 });
  const [failed] = before.slots;
  assert.equal(failed.status, "invalid");
  assert.equal(failed.content, truncated);
  assert.equal(failed.finishReason, "length");
  const after = await w.run(fakeCloudflare().fetch, { limit: 1 });
  assert.deepEqual(after.slots[0], failed);
  assert.equal(after.slots[1].status, "ok");
});

test("recovery keeps a durably started cell unobserved rather than dispatching it twice", async t => {
  const w = await workspace(t);
  let checkpoint;
  const api = fakeCloudflare({ generate: async () => {
    checkpoint = await w.read();
    return completion();
  } });
  await w.run(api.fetch, { limit: 1 });
  assert.equal(checkpoint.slots[0].status, "in_flight");
  await writeFile(join(w.dir, "run.json"), JSON.stringify(checkpoint));
  const resumed = await w.run(fakeCloudflare().fetch, { limit: 1 });
  assert.deepEqual(resumed.slots[0], checkpoint.slots[0]);
  assert.equal(resumed.slots[1].status, "ok");
});
