import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseEmoji } from "../../../src/emoji-parser.ts";
import { runDiagnostic } from "./runner.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const json = async path => JSON.parse(await readFile(path, "utf8"));
const fictitiousAccount = "a".repeat(32);
const fictitiousToken = "offline-prompt-length-token";
const hiddenMarker = "INTERNAL_PROVIDER_TEXT_MUST_NOT_BE_SAVED";
const validAnswer = JSON.stringify({ readings: ["A possible reading."], rewrite: "Please check." });
const noon = Date.UTC(2030, 0, 9, 12);

function meterResponse(totalNeurons) {
  return Response.json({ data: { viewer: { accounts: [
    { aiInferenceAdaptiveGroups: [{ sum: { totalNeurons } }] },
  ] } } });
}

function completion(content = validAnswer) {
  return Response.json({
    choices: [{ message: { content, reasoning_content: hiddenMarker }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140,
      completion_tokens_details: { reasoning_tokens: 8, note: hiddenMarker } },
  });
}

function provider({ meter = () => meterResponse(0), generate = () => completion() } = {}) {
  const requests = [];
  const meters = [];
  async function fetch(url, init) {
    const path = new URL(url);
    assert.equal(path.origin, "https://api.cloudflare.com");
    assert.equal(init.method, "POST");
    const body = JSON.parse(init.body);
    if (path.pathname === "/client/v4/graphql") {
      meters.push(body);
      return meter(body);
    }
    assert.equal(path.pathname, `/client/v4/accounts/${fictitiousAccount}/ai/v1/chat/completions`);
    requests.push(body);
    return generate(body, init.signal);
  }
  return { fetch, requests, meters };
}

async function workspace(t) {
  t.mock.timers.enable({ apis: ["Date"], now: noon });
  const dir = await mkdtemp(join(tmpdir(), "prompt-length-check-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const file of ["cases.json", "design.json"]) await copyFile(join(here, file), join(dir, file));
  return {
    dir,
    plan: () => runDiagnostic({ mode: "plan", dir, fetchImpl: () => assert.fail("Unexpected network in plan") }),
    run: (api, limit) => runDiagnostic({ mode: "live", dir, fetchImpl: api.fetch,
      accountId: fictitiousAccount, token: fictitiousToken, limit }),
    read: () => json(join(dir, "run.json")),
  };
}

test("all eight new messages receive both arms of both models and stay paired on the wire", async t => {
  const w = await workspace(t);
  const oldCases = await json(join(here, "../v1/cases.json"));
  const cases = await json(join(w.dir, "cases.json"));
  const design = await json(join(w.dir, "design.json"));
  const settings = await json(join(here, "../v1/settings.json"));
  const current = (await readFile(join(here, "../v1/prompt.txt"), "utf8")).trimEnd();
  const plan = await w.plan();
  await assert.rejects(w.read, { code: "ENOENT" });
  assert.equal(cases.length, 8);
  assert.equal(new Set(cases.map(c => c.message)).size, 8);
  for (const c of cases) {
    assert.ok(!oldCases.some(old => old.message === c.message));
    assert.ok(parseEmoji(c.message).length > 0);
    assert.ok([c.facts, c.commitments, c.ambiguities].every(value => typeof value === "string" && value.trim()));
  }
  for (const locale of ["en", "ru"]) {
    const local = cases.filter(c => c.locale === locale);
    assert.equal(local.length, 4);
    assert.deepEqual(Array.from(new Set(local.map(c => c.difficulty))).sort(), ["hard", "ordinary"]);
  }
  assert.equal(plan.slots.length, 32);
  assert.ok(plan.slots.every(s => s.status === "pending"));
  assert.equal(plan.dailyCeiling, 9000);
  assert.deepEqual(plan.slots.map(s => [s.caseId, s.modelId, s.variant]),
    design.order.map(s => [s.caseId, settings.models[s.modelIndex].id, s.variant]));
  for (let start = 0; start < 32; start += 16) {
    const block = plan.slots.slice(start, start + 16);
    const batch = cases.filter(c => block.some(s => s.caseId === c.id));
    assert.deepEqual(batch.map(c => [c.locale, c.difficulty].join("/")).sort(),
      ["en/hard", "en/ordinary", "ru/hard", "ru/ordinary"]);
    for (const { id } of settings.models) {
      assert.equal(batch.filter(c => block.find(s => s.caseId === c.id && s.modelId === id).variant === "concise").length, 2);
    }
    for (let position = 0; position < 4; position++) {
      const arms = block.filter((_, i) => i % 4 === position).map(s => s.modelId + "/" + s.variant);
      assert.equal(new Set(arms).size, 4);
    }
  }
  const api = provider();
  const done = await w.run(api);
  assert.equal(api.requests.length, 32);
  assert.equal(api.meters.length, 32);
  assert.ok(done.firstCheck.fullFits && done.firstCheck.blockFits);
  assert.equal(done.firstCheck.fullReservation, plan.projectedNeurons);
  assert.ok(done.slots.every(s => s.status === "ok" && s.content === validAnswer && s.usage.reasoning_tokens === 8));
  const pairs = new Map();
  const reservations = [];
  for (const [i, body] of api.requests.entries()) {
    const slot = done.slots[i];
    const c = cases.find(row => row.id === slot.caseId);
    const rates = settings.models.find(m => m.id === body.model);
    assert.ok(rates);
    const prompt = body.messages[0].content;
    const user = JSON.stringify({ locale: c.locale, message: c.message, audience: c.audience, context: c.context });
    const expected = { model: slot.modelId, temperature: settings.temperature, max_completion_tokens: 640, stream: false,
      messages: [{ role: "system", content: prompt }, { role: "user", content: user }] };
    assert.deepEqual(body, expected);
    if (slot.variant === "current") assert.equal(prompt, current);
    else {
      assert.equal(slot.variant, "concise");
      assert.equal(prompt, current + " " + design.extraInstruction);
    }
    const pair = JSON.stringify([c.id, slot.modelId]);
    if (!pairs.has(pair)) pairs.set(pair, []);
    pairs.get(pair).push(slot.variant);
    const bytes = Buffer.byteLength(JSON.stringify(body.messages), "utf8");
    reservations.push(Math.ceil(((bytes + 256) * rates.inputNeuronsPerMillion + 640 * rates.outputNeuronsPerMillion) / 1e6));
  }
  assert.equal(pairs.size, 16);
  for (const variants of pairs.values()) assert.deepEqual(variants.toSorted(), ["concise", "current"]);
  const sum = values => values.reduce((total, n) => total + n, 0);
  assert.equal(plan.projectedNeurons, sum(reservations));
  assert.deepEqual(plan.blockProjections, [sum(reservations.slice(0, 16)), sum(reservations.slice(16))]);
  const disk = await readFile(join(w.dir, "run.json"), "utf8");
  for (const secret of [hiddenMarker, fictitiousAccount, fictitiousToken]) assert.ok(!disk.includes(secret));
});

test("one neuron short of the first frozen block defers every call until the next UTC day", async t => {
  const w = await workspace(t);
  const { dailyCeiling, blockProjections } = await w.plan();
  const over = provider({ meter: () => meterResponse(dailyCeiling - blockProjections[0] + 1) });
  const deferred = await w.run(over, 1);
  assert.equal(over.meters.length, 1);
  assert.equal(over.requests.length, 0);
  assert.equal(deferred.stopReason, "defer_utc_day");
  assert.equal(deferred.firstCheck.fullFits, false);
  assert.equal(deferred.firstCheck.blockFits, false);
  assert.equal(Date.parse(deferred.retryAt), Date.UTC(2030, 0, 10));
  assert.ok((await w.read()).slots.every(s => s.status === "pending"));
  t.mock.timers.setTime(Date.UTC(2030, 0, 9, 23, 59, 59));
  const exact = provider({ meter: () => meterResponse(dailyCeiling - blockProjections[0]) });
  await w.run(exact, 1);
  assert.equal(exact.meters.length, 0);
  assert.equal(exact.requests.length, 0);
  t.mock.timers.setTime(Date.UTC(2030, 0, 10, 0, 0, 1));
  const admitted = await w.run(exact, 1);
  assert.equal(exact.requests.length, 1);
  assert.equal(admitted.slots.filter(s => s.status === "ok").length, 1);
  assert.equal(admitted.blockChecks.at(-1).blockFits, true);
});

test("an affordable block still waits when the inference deadline crosses UTC midnight", async t => {
  const w = await workspace(t);
  t.mock.timers.setTime(Date.UTC(2030, 0, 9, 23, 59, 1));
  const api = provider();
  const stopped = await w.run(api, 1);
  assert.equal(stopped.stopReason, "utc_day_boundary");
  assert.equal(api.requests.length, 0);
  assert.equal(stopped.slots.filter(s => s.status === "pending").length, 32);
  assert.equal(Date.parse(stopped.retryAt), Date.UTC(2030, 0, 10));
});

test("the second frozen block is deferred intact when its first cell would fit", async t => {
  const w = await workspace(t);
  const { dailyCeiling, blockProjections } = await w.plan();
  const api = provider({ meter: () => meterResponse(api.requests.length < 16 ? 0 : dailyCeiling - blockProjections[1] + 1) });
  const partial = await w.run(api);
  assert.equal(api.requests.length, 16);
  assert.equal(partial.stopReason, "defer_utc_day");
  assert.deepEqual(partial.slots.map(s => s.status),
    [...Array(16).fill("ok"), ...Array(16).fill("pending")]);
  t.mock.timers.setTime(Date.UTC(2030, 0, 10, 12));
  const next = provider();
  const completed = await w.run(next);
  assert.equal(next.requests.length, 16);
  assert.deepEqual(completed.slots.slice(0, 16), partial.slots.slice(0, 16));
  assert.ok(completed.slots.every(s => s.status === "ok"));
});

test("a partial receipt cannot free local reservation when unrelated account spend rises", async t => {
  const w = await workspace(t);
  const first = provider({ generate: () => Response.json({
    choices: [{ finish_reason: "length", message: { reasoning_content: hiddenMarker, content: '{"readings":' } }],
    usage: { completion_tokens_details: { reasoning_tokens: 9 }, total_tokens: -3 },
  }) });
  const before = await w.run(first, 1);
  const row = before.slots[0];
  assert.equal(row.status, "invalid");
  assert.equal(row.finishReason, "length");
  assert.equal(row.content, '{"readings":');
  assert.deepEqual(row.usage, { prompt_tokens: null, completion_tokens: null, total_tokens: null,
    cached_tokens: null, reasoning_tokens: 9 });
  assert.ok(row.reservedNeurons > 1);
  const stale = provider({ meter: () => meterResponse(before.dailyCeiling - row.reservedNeurons) });
  const stopped = await w.run(stale);
  assert.equal(stale.requests.length, 0);
  assert.equal(stopped.stopReason, "budget");
  assert.deepEqual(stopped.slots, before.slots);
  const disk = await readFile(join(w.dir, "run.json"), "utf8");
  assert.ok(!disk.includes(hiddenMarker));
});

test("an aborted 60 second deadline stays a single attempt and missing cells keep unknown receipts", async t => {
  const w = await workspace(t);
  const deadlines = new WeakMap();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", ms => {
    const signal = timeout(ms === 60000 ? 5 : ms);
    deadlines.set(signal, ms);
    return signal;
  });
  let scheduled;
  const stalled = provider({ generate(_body, signal) {
    scheduled = deadlines.get(signal);
    return new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error("No deadline fired")), 500);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      }, { once: true });
    });
  } });
  const before = await w.run(stalled, 1);
  const failed = before.slots[0];
  assert.equal(scheduled, 60000);
  assert.equal(failed.status, "timeout");
  assert.equal(failed.content, null);
  assert.equal(failed.usage, null);
  assert.ok(failed.reservedNeurons > 0);
  assert.equal(before.slots.filter(s => s.status === "pending" && s.latencyMs === null &&
    s.usage === null && s.content === null && s.startedAt === null).length, 31);
  const next = provider();
  const resumed = await w.run(next, 1);
  assert.equal(next.requests.length, 1);
  assert.deepEqual(resumed.slots[0], failed);
  assert.equal(resumed.slots[1].status, "ok");
  assert.notDeepEqual(next.requests[0], stalled.requests[0]);
});

test("a partial analytics response blocks inference even when the included numeric cost is zero", async t => {
  const w = await workspace(t);
  const api = provider({ meter: async () => Response.json({
    ...await meterResponse(0).json(), errors: [{ message: hiddenMarker }],
  }) });
  const stopped = await w.run(api);
  assert.equal(stopped.stopReason, "analytics_unavailable");
  assert.equal(api.requests.length, 0);
  assert.equal(stopped.slots.filter(s => s.status === "pending").length, 32);
  assert.ok(!(await readFile(join(w.dir, "run.json"), "utf8")).includes(hiddenMarker));
});

test("a checkpoint saved before the provider returns cannot be replayed after interruption", async t => {
  const w = await workspace(t);
  let checkpoint;
  const first = provider({ generate: async () => {
    checkpoint = await w.read();
    return completion();
  } });
  await w.run(first, 1);
  assert.equal(checkpoint.slots[0].status, "in_flight");
  await writeFile(join(w.dir, "run.json"), JSON.stringify(checkpoint));
  const next = provider();
  const resumed = await w.run(next, 1);
  assert.equal(next.requests.length, 1);
  assert.notDeepEqual(first.requests[0], next.requests[0]);
  assert.deepEqual(resumed.slots[0], checkpoint.slots[0]);
  assert.equal(resumed.slots[1].status, "ok");
});
