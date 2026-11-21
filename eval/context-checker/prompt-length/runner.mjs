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
  const files = { design: join(dir, "design.json"), cases: join(dir, "cases.json"),
    prompt: join(v1, "prompt.txt"), settings: join(v1, "settings.json"),
    protocol: join(directory, "protocol.md"), collector: fileURLToPath(import.meta.url) };
  const fingerprints = {}, text = {};
  for (const [name, path] of Object.entries(files)) {
    const bytes = await readFile(path);
    fingerprints[name] = createHash("sha256").update(bytes).digest("hex");
    text[name] = bytes.toString("utf8");
  }
  const settings = JSON.parse(text.settings);
  const design = JSON.parse(text.design);
  const cases = JSON.parse(text.cases);
  check(settings.models.length === 2 && settings.maxAttemptsPerSlot === 1 &&
    settings.max_tokens === 640 && settings.timeoutMs === 60000, "Unexpected v1 settings.");
  check(design.dailyCeiling === 9000 && design.blockSize === 16 && nonblank(design.extraInstruction) &&
    design.order.length === 32 && cases.length === 8, "Invalid study design.");
  const byId = new Map(cases.map(c => [c.id, c]));
  check(byId.size === cases.length && cases.every(c => nonblank(c.id) &&
    [c.message, c.audience, c.context, c.facts, c.commitments, c.ambiguities].every(nonblank) &&
    ["ordinary", "hard"].includes(c.difficulty)),
    "Duplicate or invalid case.");
  const base = text.prompt.trimEnd();
  const prompts = { current: base, concise: base + " " + design.extraInstruction };
  const histories = [], slots = [], blockProjections = [];
  const seen = new Set();
  for (let offset = 0; offset < design.order.length; offset += design.blockSize) {
    const blockCases = new Set();
    let projected = 0;
    for (const { caseId, modelIndex, variant } of design.order.slice(offset, offset + design.blockSize)) {
      const key = JSON.stringify([caseId, modelIndex, variant]);
      check(byId.has(caseId) && [0, 1].includes(modelIndex) && Object.hasOwn(prompts, variant) && !seen.has(key),
        "Invalid or duplicate planned cell.");
      seen.add(key);
      blockCases.add(byId.get(caseId));
      const model = settings.models[modelIndex];
      const history = messagesFor(prompts[variant], byId.get(caseId));
      histories.push(history);
      projected += reservation(model, history, settings.max_tokens);
      slots.push({ caseId, modelId: model.id, variant, status: "pending", content: null, usage: null,
        httpStatus: null, finishReason: null, latencyMs: null, startedAt: null, reservedNeurons: 0,
        accountNeuronsBefore: null });
    }
    const group = [...blockCases];
    check(group.length === 4 && ["en", "ru"].every(locale =>
      new Set(group.filter(c => c.locale === locale).map(c => c.difficulty)).size === 2),
      "Each block must contain four complete cases balanced across locales, with both difficulties.");
    blockProjections.push(projected);
  }
  const projectedNeurons = blockProjections.reduce((sum, n) => sum + n, 0);
  return { histories, plan: { fingerprints, settings, dailyCeiling: design.dailyCeiling, projectedNeurons,
    blockSize: design.blockSize, blockProjections, slots, firstCheck: null, blockChecks: [], lastCheck: null,
    retryAt: null, stopReason: null } };
}

async function restore(dir, plan) {
  let bytes;
  try { bytes = await readFile(join(dir, "run.json")); }
  catch (error) { if (error.code === "ENOENT") return plan; throw error; }
  const ledger = JSON.parse(bytes.toString("utf8"));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check(["fingerprints", "settings", "dailyCeiling", "projectedNeurons", "blockSize", "blockProjections"]
    .every(k => same(ledger[k], plan[k])) && ledger.slots?.length === plan.slots.length &&
    Array.isArray(ledger.blockChecks) && (ledger.retryAt === null || Number.isFinite(Date.parse(ledger.retryAt))),
    "Frozen study inputs or settings differ.");
  for (const [i, slot] of ledger.slots.entries()) {
    const expected = plan.slots[i];
    check(slot.caseId === expected.caseId && slot.modelId === expected.modelId && slot.variant === expected.variant &&
      knownStatuses.includes(slot.status) && (slot.status === "pending" ? same(slot, expected) :
        Number.isInteger(slot.reservedNeurons) && slot.reservedNeurons > 0 &&
        Number.isFinite(slot.accountNeuronsBefore) && slot.accountNeuronsBefore >= 0 &&
        Number.isFinite(Date.parse(slot.startedAt))), "Invalid study ledger.");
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
  check((data?.errors == null || Array.isArray(data.errors) && data.errors.length === 0) &&
    Array.isArray(accounts) && accounts.length === 1, "Account usage unavailable.");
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
  token, limit = Infinity, clock = () => new Date() } = {}) {
  check(["plan", "live"].includes(mode), "Use plan or live.");
  const { plan, histories } = await prepare(dir);
  if (mode === "plan") return restore(dir, plan);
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
    const state = await restore(dir, plan);
    if (state.retryAt && clock().getTime() < Date.parse(state.retryAt)) return state;
    state.retryAt = null;
    let calls = 0;
    state.stopReason = null;
    for (const [index, slot] of state.slots.entries()) {
      if (slot.status !== "pending") continue;
      if (calls >= limit) { state.stopReason = "limit"; break; }
      if (state.slots.some(s => charge(s, state.settings.models) > s.reservedNeurons)) {
        state.stopReason = "reservation_exceeded"; break;
      }
      const before = clock().toISOString();
      const day = before.slice(0, 10);
      let observed;
      try { observed = await accountUsage(fetchImpl, accountId, token, before); }
      catch { state.stopReason = "analytics_unavailable"; break; }
      const model = state.settings.models.find(m => m.id === slot.modelId);
      const history = histories[index];
      const reserve = reservation(model, history, state.settings.max_tokens);
      const floor = accountFloor(state, day, observed);
      const nextMidnight = new Date(Date.parse(day + "T00:00:00Z") + 86400000).toISOString();
      state.lastCheck = { at: before, accountNeurons: observed, accountFloor: floor, nextReservation: reserve };
      // Admit each complete balanced block before sampling its first cell.
      if (index % state.blockSize === 0) {
        const block = index / state.blockSize;
        const blockReservation = state.blockProjections[block];
        const blockFits = floor + blockReservation <= state.dailyCeiling;
        const gate = { ...state.lastCheck, block: block + 1, blockReservation,
          blockTotal: floor + blockReservation, blockFits };
        if (block === 0) {
          gate.fullReservation = state.projectedNeurons;
          gate.fullTotal = floor + state.projectedNeurons;
          gate.fullFits = gate.fullTotal <= state.dailyCeiling;
        }
        state.blockChecks.push(gate);
        if (!state.firstCheck) state.firstCheck = gate;
        if (!blockFits) {
          state.stopReason = "defer_utc_day";
          state.retryAt = nextMidnight;
          break;
        }
      }
      if (floor + reserve > state.dailyCeiling) {
        state.stopReason = "budget";
        state.retryAt = nextMidnight;
        break;
      }
      const now = clock();
      // Today's allowance only covers a request whose deadline falls on the same UTC day.
      if (day !== new Date(now.getTime() + state.settings.timeoutMs).toISOString().slice(0, 10)) {
        state.stopReason = "utc_day_boundary";
        state.retryAt = nextMidnight;
        break;
      }
      Object.assign(slot, { status: "in_flight", startedAt: now.toISOString(), accountNeuronsBefore: observed,
        reservedNeurons: reserve });
      // Record the attempt before dispatch so a restart cannot sample or charge this cell twice.
      await save(dir, state);
      const body = { model: model.id, messages: history, temperature: state.settings.temperature,
        max_completion_tokens: state.settings.max_tokens, stream: false };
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
      blockProjections: state.blockProjections, counts, stopReason: state.stopReason, retryAt: state.retryAt }));
  } catch (error) {
    console.error(error instanceof DiagnosticError ? error.message : "Diagnostic failed. Check local files and arguments.");
    process.exitCode = 1;
  }
}
