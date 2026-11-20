import { createHash } from "node:crypto";
import { mkdir, open, readFile, readdir, realpath, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parseEmoji } from "../../src/emoji-parser.ts";

const defaultVersion = fileURLToPath(new URL("./v1/", import.meta.url));
const positiveInteger = (n) => Number.isSafeInteger(n) && n > 0;
const nonblank = (s) => typeof s === "string" && s.trim().length > 0;
const statuses = ["pending", "in_flight", "ok", "invalid", "http_error", "timeout", "network_error"];

class EvaluationError extends Error {}
function requireValue(condition, message) {
  if (!condition) throw new EvaluationError(message);
}

function asciiJson(value) {
  return JSON.stringify(value, null, 2).replace(/[^\x20-\x7e\n]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "\n";
}

function json(text) {
  try { return JSON.parse(text); }
  catch { throw new EvaluationError("Invalid JSON file."); }
}

// Only these four fields cross the inference boundary.
function messagesFor(prompt, { locale, message, audience, context }) {
  return [
    { role: "system", content: prompt },
    { role: "user", content: JSON.stringify({ locale, message, audience, context }) },
  ];
}

async function prepare(versionDir) {
  const fingerprints = {};
  const digest = (data) => createHash("sha256").update(data).digest("hex");
  const files = {};
  for (const name of (await readdir(versionDir)).filter(n => /\.(md|txt|json)$/.test(n)).sort()) {
    const bytes = await readFile(join(versionDir, name));
    fingerprints[name] = digest(bytes);
    files[name] = bytes.toString("utf8");
  }
  for (const [name, path] of Object.entries({
    runner: import.meta.url, parser: new URL("../../src/emoji-parser.ts", import.meta.url),
    emojiData: new URL("../../src/data/emoji-18.0.json", import.meta.url),
  })) fingerprints[name] = digest(await readFile(new URL(path)));
  fingerprints.segmenter = `node=${process.versions.node};icu=${process.versions.icu};unicode=${process.versions.unicode}`;

  const cases = json(files["cases.json"]);
  const settings = json(files["settings.json"]);
  const prompt = files["prompt.txt"]?.trimEnd();
  requireValue(nonblank(prompt) && nonblank(files["protocol.md"]), "Missing prompt or protocol.");
  requireValue(settings.models?.length === 2 && new Set(settings.models.map(m => m.id)).size === 2,
    "Expected two distinct candidates.");
  requireValue(settings.maxAttemptsPerSlot === 1 && positiveInteger(settings.max_tokens) &&
    positiveInteger(settings.timeoutMs) && positiveInteger(settings.neuronCeiling) &&
    settings.neuronCeiling <= 10000 && Number.isFinite(settings.temperature), "Invalid evaluation settings.");
  for (const model of settings.models) {
    requireValue(/^@cf\/[a-z0-9.-]+\/[a-z0-9.-]+$/.test(model.id) &&
      [model.inputNeuronsPerMillion, model.outputNeuronsPerMillion, model.inputUsdPerMillion,
        model.outputUsdPerMillion].every(n => Number.isFinite(n) && n > 0), "Invalid candidate rates.");
  }

  requireValue(Array.isArray(cases) && cases.length === 26, "Expected 24 cases and two controls.");
  const controls = [];
  const slots = [];
  const messages = new Map();
  const seen = new Set();
  const counts = { en: 0, ru: 0 };
  const controlLocales = new Set();
  for (const item of cases) {
    requireValue(!seen.has(item.id) && nonblank(item.id) && ["en", "ru"].includes(item.locale) &&
      [item.message, item.audience, item.context].every(v => typeof v === "string") &&
      nonblank(item.message) && nonblank(item.expected) &&
      ["ordinary", "hard", "control"].includes(item.difficulty), "Invalid case.");
    seen.add(item.id);
    const recognized = parseEmoji(item.message);
    requireValue((recognized.length === 0) === (item.difficulty === "control"),
      "Case difficulty conflicts with deterministic parser result.");
    if (recognized.length === 0) {
      controls.push({ caseId: item.id, status: "no_emoji" });
      controlLocales.add(item.locale);
      continue;
    }
    messages.set(item.id, messagesFor(prompt, item));
    counts[item.locale]++;
    const models = messages.size % 2 ? settings.models : settings.models.toReversed();
    for (const model of models) {
      slots.push({ caseId: item.id, modelId: model.id, status: "pending", content: null, usage: null,
        latencyMs: null, httpStatus: null, reservedNeurons: 0, startedAt: null, finishReason: null });
    }
  }
  requireValue(counts.en === 12 && counts.ru === 12 && controls.length === 2 && controlLocales.size === 2,
    "Invalid locale or control counts.");
  const projectedNeurons = slots.reduce((total, slot) => {
    const model = settings.models.find(m => m.id === slot.modelId);
    return total + reservation(model, messages.get(slot.caseId), settings.max_tokens);
  }, 0);
  const plan = { version: "v1", fingerprints, settings, projectedNeurons, controls, slots, dailyCeilings: {}, stopReason: null };
  return { plan, messages };
}

async function resume(outDir, plan) {
  if (!outDir) return plan;
  let text;
  try { text = await readFile(join(outDir, "run.json"), "utf8"); }
  catch (error) { if (error.code === "ENOENT") return plan; throw error; }
  const state = json(text);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  requireValue(["version", "fingerprints", "settings", "projectedNeurons", "controls"].every(k => same(state[k], plan[k])),
    "Frozen inputs, settings or runtime differ from this run.");
  requireValue(state.slots?.length === plan.slots.length && state.slots.every((s, i) =>
    s.caseId === plan.slots[i].caseId && s.modelId === plan.slots[i].modelId && statuses.includes(s.status) &&
    (s.status === "pending" ? same(s, plan.slots[i]) : positiveInteger(s.reservedNeurons) &&
      typeof s.startedAt === "string" && Number.isFinite(Date.parse(s.startedAt)))) &&
    state.dailyCeilings && Object.values(state.dailyCeilings).every(n => Number.isSafeInteger(n) && n >= 0),
    "Invalid run ledger. Refusing to dispatch.");
  return state;
}

async function save(outDir, state) {
  const target = join(outDir, "run.json");
  const tmp = target + ".tmp";
  const handle = await open(tmp, "w", 0o600);
  try { await handle.writeFile(asciiJson(state)); await handle.sync(); }
  finally { await handle.close(); }
  await rename(tmp, target);
  const directory = await open(outDir, "r");
  try { await directory.sync(); } finally { await directory.close(); }
}

function reportedUsage(value) {
  const count = (n) => Number.isSafeInteger(n) && n >= 0 ? n : null;
  const usage = {
    prompt_tokens: count(value?.prompt_tokens), completion_tokens: count(value?.completion_tokens),
    total_tokens: count(value?.total_tokens), cached_tokens: count(value?.prompt_tokens_details?.cached_tokens),
    reasoning_tokens: count(value?.completion_tokens_details?.reasoning_tokens),
  };
  return Object.values(usage).every(n => n === null) ? null : usage;
}

function validContent(content) {
  if (typeof content !== "string") return false;
  try {
    const data = JSON.parse(content);
    return data !== null && typeof data === "object" && Object.keys(data).length === 2 &&
      Array.isArray(data.readings) && data.readings.length >= 1 && data.readings.length <= 3 &&
      data.readings.every(nonblank) && nonblank(data.rewrite);
  } catch { return false; }
}

function neurons(model, input, output) {
  return Math.ceil((input * model.inputNeuronsPerMillion + output * model.outputNeuronsPerMillion) / 1e6);
}

function reservation(model, messages, maxTokens) {
  // UTF-8 bytes overstate the usual token count. Allow room for the provider's chat template.
  const inputAllowance = Buffer.byteLength(JSON.stringify(messages)) + 256;
  return neurons(model, inputAllowance, maxTokens);
}

function charge(slot, models) {
  const usage = slot.usage;
  if (usage?.prompt_tokens != null && usage.completion_tokens != null &&
    (usage.total_tokens == null || usage.total_tokens === usage.prompt_tokens + usage.completion_tokens)) {
    return neurons(models.find(m => m.id === slot.modelId), usage.prompt_tokens, usage.completion_tokens);
  }
  return slot.reservedNeurons;
}

async function request(slot, body, { accountId, token, fetchImpl }, timeoutMs) {
  const start = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`, {
      method: "POST", redirect: "error", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body), signal,
    });
    slot.httpStatus = response.status;
    if (!response.ok) {
      slot.status = "http_error";
      await response.body?.cancel();
      return;
    }
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { slot.status = "invalid"; return; }
    const choice = data?.choices?.[0];
    slot.usage = reportedUsage(data?.usage);
    slot.finishReason = ["stop", "length", "content_filter", "tool_calls"].includes(choice?.finish_reason)
      ? choice.finish_reason : null;
    const content = choice?.message?.content;
    if (typeof content === "string" && !content.includes(token) && !content.includes(accountId)) slot.content = content;
    slot.status = validContent(slot.content) ? "ok" : "invalid";
  } catch (error) {
    slot.status = signal.aborted || error?.name === "TimeoutError" ? "timeout" : "network_error";
  } finally {
    slot.latencyMs = Math.round(performance.now() - start);
  }
}

export async function runEvaluation({ mode = "dry-run", versionDir = defaultVersion, outDir, availableNeurons,
  limit = Infinity, fetchImpl = fetch, accountId, token } = {}) {
  requireValue(mode === "dry-run" || mode === "live", "Use dry-run or live.");
  const { plan, messages } = await prepare(versionDir);
  if (mode === "dry-run") return resume(outDir, plan);
  requireValue(nonblank(outDir) && Number.isSafeInteger(availableNeurons) && availableNeurons >= 0 &&
    availableNeurons <= 10000 && (limit === Infinity || positiveInteger(limit)),
    "Live mode requires --out DIR, --available-neurons 0..10000 and an optional positive --limit.");
  await mkdir(outDir, { recursive: true, mode: 0o700 });
  requireValue(await realpath(outDir) !== await realpath(versionDir), "Keep the run outside the frozen inputs directory.");
  const lockPath = join(outDir, ".run.lock");
  let lock;
  try { lock = await open(lockPath, "wx", 0o600); }
  catch (error) {
    if (error.code === "EEXIST") throw new EvaluationError("Run is locked. Verify the recorded PID before recovering a stale lock.");
    throw error;
  }
  try {
    await lock.writeFile(String(process.pid) + "\n");
    const state = await resume(outDir, plan);
    const { settings } = state;
    const day = new Date().toISOString().slice(0, 10);
    const charged = (slots) => slots.reduce((sum, s) => sum + charge(s, settings.models), 0);
    const today = () => state.slots.filter(s => s.startedAt?.startsWith(day));
    // An invocation supplies the current account headroom. Retain the earlier cap once any call was sent.
    const todayCost = charged(today());
    const priorCap = today().length ? state.dailyCeilings[day] : undefined;
    state.dailyCeilings[day] = Math.min(priorCap ?? 10000, todayCost + availableNeurons);
    state.stopReason = null;
    let calls = 0;
    for (const slot of state.slots) {
      if (slot.status !== "pending") continue;
      if (calls >= limit) { state.stopReason = "limit"; break; }
      if (new Date().toISOString().slice(0, 10) !== day) { state.stopReason = "utc_day_changed"; break; }
      if (state.slots.some(s => charge(s, settings.models) > s.reservedNeurons)) {
        state.stopReason = "reservation_exceeded"; break;
      }
      const model = settings.models.find(m => m.id === slot.modelId);
      const body = { model: model.id, messages: messages.get(slot.caseId), temperature: settings.temperature,
        max_completion_tokens: settings.max_tokens, stream: false };
      const reserve = reservation(model, body.messages, settings.max_tokens);
      if (charged(state.slots) + reserve > settings.neuronCeiling || charged(today()) + reserve > state.dailyCeilings[day]) {
        state.stopReason = "budget"; break;
      }
      requireValue(nonblank(accountId) && nonblank(token), "Missing live credentials.");
      Object.assign(slot, { status: "in_flight", reservedNeurons: reserve, startedAt: new Date().toISOString() });
      await save(outDir, state);
      await request(slot, body, { accountId, token, fetchImpl }, settings.timeoutMs);
      calls++;
      await save(outDir, state);
      if (["http_error", "timeout", "network_error"].includes(slot.status)) {
        state.stopReason = slot.status; break;
      }
    }
    await save(outDir, state);
    return state;
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      out: { type: "string" }, "available-neurons": { type: "string" }, limit: { type: "string" },
    } });
    requireValue(positionals.length === 1, "Use dry-run or live.");
    const mode = positionals[0];
    const state = await runEvaluation({ mode, outDir: values.out,
      availableNeurons: values["available-neurons"] === undefined ? undefined : Number(values["available-neurons"]),
      limit: values.limit === undefined ? undefined : Number(values.limit),
      ...(mode === "live" && { token: process.env.CLOUDFLARE_API_TOKEN, accountId: process.env.CLOUDFLARE_ACCOUNT_ID }),
    });
    const counts = Object.fromEntries(statuses.map(s => [s, state.slots.filter(slot => slot.status === s).length]));
    console.log(JSON.stringify({ version: state.version, controls: state.controls.length,
      projectedNeurons: state.projectedNeurons, counts, stopReason: state.stopReason }));
  } catch (error) {
    console.error(error instanceof EvaluationError ? error.message : "Evaluation failed. Check arguments, input files and run directory.");
    process.exitCode = 1;
  }
}
