import { createHash } from "node:crypto";
import { open, readFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const directory = fileURLToPath(new URL("./", import.meta.url));
const v1 = fileURLToPath(new URL("../v1/", import.meta.url));
const nonblank = s => typeof s === "string" && s.trim().length > 0;
const knownStatuses = ["pending", "in_flight", "ok", "invalid", "http_error", "timeout", "network_error"];
class DiagnosticError extends Error {}
function check(value, message) {
  if (!value) throw new DiagnosticError(message);
}

// Match the frozen v1 collector's request, schema, receipt fields and reservation calculation.
function asciiJson(value) {
  return JSON.stringify(value, null, 2).replace(/[^\x20-\x7e\n]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "\n";
}

function messagesFor(prompt, { locale, message, audience, context }) {
  return [
    { role: "system", content: prompt },
    { role: "user", content: JSON.stringify({ locale, message, audience, context }) },
  ];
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
  // Without reliable usage, releasing any of the reservation could overspend the daily budget.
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

async function prepare(dir) {
  const files = { design: join(dir, "design.json"), cases: join(v1, "cases.json"),
    prompt: join(v1, "prompt.txt"), settings: join(v1, "settings.json"),
    protocol: join(directory, "protocol.md"), collector: fileURLToPath(import.meta.url) };
  const fingerprints = {}, text = {};
  for (const [name, path] of Object.entries(files)) {
    const bytes = await readFile(path);
    fingerprints[name] = createHash("sha256").update(bytes).digest("hex");
    text[name] = bytes.toString("utf8");
  }
  const design = JSON.parse(text.design);
  const settings = JSON.parse(text.settings);
  const corpus = JSON.parse(text.cases);
  const selected = corpus.filter(c => design.caseIds.includes(c.id) && c.difficulty !== "control");
  const count = selected.length;
  check(count >= 2 && count <= 6 && count === design.caseIds.length &&
    selected.filter(c => c.locale === "en").length === count / 2 &&
    selected.filter(c => c.locale === "ru").length === count / 2, "Invalid or unbalanced case selection.");
  check(settings.models.length === 2 && settings.maxAttemptsPerSlot === 1 &&
    settings.max_tokens === 640 && settings.timeoutMs === 60000, "Unexpected v1 settings.");
  check(Number.isSafeInteger(design.dailyCeiling) && design.dailyCeiling > 0 && design.dailyCeiling <= 9000,
    "Invalid diagnostic ceiling.");
  check(design.order.length === count * 4, "Incomplete planned factorial.");
  const messages = new Map(selected.map(c => [c.id, messagesFor(text.prompt.trimEnd(), c)]));
  let projectedNeurons = 0;
  const seen = new Set();
  const slots = design.order.map(({ caseId, modelIndex, cap }) => {
    const key = JSON.stringify([caseId, modelIndex, cap]);
    check(messages.has(caseId) && [0, 1].includes(modelIndex) && [640, 1280].includes(cap) && !seen.has(key),
      "Invalid or duplicated diagnostic cell.");
    seen.add(key);
    const model = settings.models[modelIndex];
    projectedNeurons += reservation(model, messages.get(caseId), cap);
    return { caseId, modelId: model.id, cap, status: "pending", content: null, usage: null, httpStatus: null,
      finishReason: null, latencyMs: null, startedAt: null, reservedNeurons: 0, accountNeuronsBefore: null };
  });
  return { messages, plan: { fingerprints, settings, dailyCeiling: design.dailyCeiling, projectedNeurons,
    slots, lastCheck: null, stopReason: null } };
}

async function restore(dir, plan, mode) {
  let bytes;
  try { bytes = await readFile(join(dir, "run.json")); }
  catch (error) { if (error.code === "ENOENT") return plan; throw error; }
  const ledger = JSON.parse(bytes.toString("utf8"));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let expectedFingerprints = plan.fingerprints;
  if (mode === "plan" && ledger.fingerprints?.collector !== expectedFingerprints.collector) {
    const audit = JSON.parse(await readFile(new URL("./offline-audit.json", import.meta.url), "utf8"));
    if (expectedFingerprints.collector === audit.annotatedCollector && ledger.fingerprints?.collector === audit.recordedCollector &&
        createHash("sha256").update(bytes).digest("hex") === audit.completedLedger) {
      expectedFingerprints = { ...expectedFingerprints, collector: audit.recordedCollector };
    }
  }
  check(same(ledger.fingerprints, expectedFingerprints) &&
    ["settings", "dailyCeiling", "projectedNeurons"].every(k => same(ledger[k], plan[k])) &&
    ledger.slots?.length === plan.slots.length, "Frozen diagnostic inputs or settings differ.");
  for (const [i, slot] of ledger.slots.entries()) {
    const expected = plan.slots[i];
    check(slot.caseId === expected.caseId && slot.modelId === expected.modelId && slot.cap === expected.cap &&
      knownStatuses.includes(slot.status) && (slot.status === "pending" ? same(slot, expected) :
        Number.isInteger(slot.reservedNeurons) && slot.reservedNeurons > 0 &&
        Number.isFinite(slot.accountNeuronsBefore) && slot.accountNeuronsBefore >= 0 &&
        Number.isFinite(Date.parse(slot.startedAt))), "Invalid diagnostic ledger.");
  }
  return ledger;
}

const usageQuery = `query ($a:String!, $s:Time!, $e:Time!) {
  viewer { accounts(filter:{accountTag:$a}) {
    aiInferenceAdaptiveGroups(limit:1,filter:{datetime_geq:$s,datetime_leq:$e}) { sum { totalNeurons } }
  } }
}`;

async function accountUsage(fetchImpl, accountId, token, now) {
  const day = now.slice(0, 10);
  const response = await fetchImpl("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query: usageQuery, variables: { a: accountId, s: day + "T00:00:00Z", e: now } }),
  });
  check(response.ok, "Account usage unavailable.");
  const data = await response.json();
  const accounts = data?.data?.viewer?.accounts;
  check(!data?.errors?.length && Array.isArray(accounts) && accounts.length === 1, "Account usage unavailable.");
  const groups = accounts[0]?.aiInferenceAdaptiveGroups;
  check(Array.isArray(groups) && groups.length <= 1, "Account usage unavailable.");
  const neurons = groups.length === 0 ? 0 : groups[0]?.sum?.totalNeurons;
  check(Number.isFinite(neurons) && neurons >= 0, "Account usage unavailable.");
  return neurons;
}

function accountFloor(ledger, today, observed) {
  // Analytics cannot identify which local calls are already included. Allow double counting.
  const attemptedToday = ledger.slots.filter(slot => slot.startedAt?.startsWith(today));
  const local = attemptedToday.reduce((sum, slot) => sum + charge(slot, ledger.settings.models), 0);
  const peak = attemptedToday.reduce((highest, slot) => Math.max(highest, slot.accountNeuronsBefore), observed);
  return peak + local;
}

export async function runDiagnostic({ mode = "plan", dir = directory, fetchImpl = fetch, accountId,
  token, limit = Infinity } = {}) {
  check(["plan", "live"].includes(mode), "Use plan or live.");
  const { plan, messages } = await prepare(dir);
  if (mode === "plan") return restore(dir, plan, mode);
  check(nonblank(accountId) && nonblank(token), "Missing live credentials.");
  check(limit === Infinity || Number.isSafeInteger(limit) && limit > 0, "Invalid dispatch limit.");
  const lockPath = join(dir, ".run.lock");
  let lock;
  try { lock = await open(lockPath, "wx", 0o600); }
  catch (error) {
    if (error.code === "EEXIST") throw new DiagnosticError("Run is locked. Verify process ownership before recovery.");
    throw error;
  }
  try {
    await lock.writeFile(String(process.pid) + "\n");
    const state = await restore(dir, plan, mode);
    let calls = 0;
    state.stopReason = null;
    for (const slot of state.slots) {
      if (slot.status !== "pending") continue;
      if (calls >= limit) { state.stopReason = "limit"; break; }
      if (state.slots.some(s => charge(s, state.settings.models) > s.reservedNeurons)) {
        state.stopReason = "reservation_exceeded"; break;
      }
      const before = new Date().toISOString();
      const day = before.slice(0, 10);
      let observed;
      try { observed = await accountUsage(fetchImpl, accountId, token, before); }
      catch { state.stopReason = "analytics_unavailable"; break; }
      const model = state.settings.models.find(m => m.id === slot.modelId);
      const history = messages.get(slot.caseId);
      const reserve = reservation(model, history, slot.cap);
      const floor = accountFloor(state, day, observed);
      state.lastCheck = { at: before, accountNeurons: observed, accountFloor: floor, nextReservation: reserve };
      if (floor + reserve > state.dailyCeiling) { state.stopReason = "budget"; break; }
      const now = new Date();
      // Today's allowance only covers a request whose deadline falls on the same UTC day.
      if (day !== new Date(now.getTime() + state.settings.timeoutMs).toISOString().slice(0, 10)) {
        state.stopReason = "utc_day_boundary"; break;
      }
      Object.assign(slot, { status: "in_flight", startedAt: now.toISOString(), accountNeuronsBefore: observed,
        reservedNeurons: reserve });
      // Record the attempt before dispatch so a restart cannot sample or charge this cell twice.
      await save(dir, state);
      const body = { model: model.id, messages: history, temperature: state.settings.temperature,
        max_completion_tokens: slot.cap, stream: false };
      await request(slot, body, { accountId, token, fetchImpl }, state.settings.timeoutMs);
      calls++;
      await save(dir, state);
      if (slot.status === "http_error" || slot.status === "network_error") {
        state.stopReason = slot.status; break;
      }
    }
    await save(dir, state);
    return state;
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: { limit: { type: "string" } } });
    check(positionals.length === 1, "Use plan or live.");
    const mode = positionals[0];
    const state = await runDiagnostic({ mode, limit: values.limit === undefined ? Infinity : Number(values.limit),
      ...(mode === "live" && { accountId: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_API_TOKEN }) });
    const counts = Object.fromEntries(knownStatuses.map(status => [status, state.slots.filter(s => s.status === status).length]));
    console.log(JSON.stringify({ projectedNeurons: state.projectedNeurons, dailyCeiling: state.dailyCeiling,
      counts, stopReason: state.stopReason }));
  } catch (error) {
    console.error(error instanceof DiagnosticError ? error.message : "Diagnostic failed. Check local files and arguments.");
    process.exitCode = 1;
  }
}
