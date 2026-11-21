import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const design = read("design.json"), cases = read("cases.json");
const { models, timeoutMs } = read("../v1/settings.json");
const { slots, fingerprints } = read("run.json");
const frozenFiles = { cases: "cases.json", design: "design.json", protocol: "protocol.md",
  prompt: "../v1/prompt.txt", settings: "../v1/settings.json", collector: "runner.mjs" };
for (const [key, path] of Object.entries(frozenFiles)) {
  const bytes = readFileSync(new URL(path, import.meta.url));
  if (createHash("sha256").update(bytes).digest("hex") !== fingerprints[key]) {
    throw Error("The study files differ from the collected run.");
  }
}
const variants = ["current", "concise"];
const issueTypes = ["new_promise", "lost_condition", "facts_or_commitments", "ambiguity_or_intent", "locale"];
const observed = s => !["pending", "in_flight"].includes(s.status);
const onTime = s => ["ok", "invalid"].includes(s.status) && s.httpStatus === 200 &&
  Number.isFinite(s.latencyMs) && s.latencyMs <= timeoutMs;
const median = ns => {
  if (!ns.length) return null;
  const a = ns.toSorted((a,b) => a-b);
  return (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)])/2;
};
if (slots.length !== design.order.length) throw Error("Incomplete slot inventory.");
const rows = slots.map((s, i) => {
  const spec = design.order[i];
  if (s.caseId !== spec.caseId || s.modelId !== models[spec.modelIndex].id || s.variant !== spec.variant) {
    throw Error("The ledger differs from the preregistered order.");
  }
  const answer = s.status === "ok" ? JSON.parse(s.content) : null;
  const id = createHash("sha256").update(JSON.stringify([s.caseId, s.modelId, s.variant, s.content])).digest("hex").slice(0,16);
  const length = answer ? [...answer.readings, answer.rewrite].reduce((n, str) => n + [...str].length, 0) : null;
  return { ...s, id, answer, length };
});
const valid = rows.filter(s => s.answer);
function packet() {
  return valid.map(({ id, caseId, answer }) => {
    const { locale, message, audience, context, facts, commitments, ambiguities } = cases.find(c => c.id === caseId);
    return { id, locale, message, audience, context, facts, commitments, ambiguities, answer };
  }).sort((a,b) => a.id.localeCompare(b.id));
}

function loadRatings() {
  const records = read("ratings.json");
  const ratings = new Map(records.map(r => [r.id, r]));
  if (records.length !== ratings.size || ratings.size !== valid.length) throw Error("Rating coverage differs.");
  for (const { id } of valid) {
    const r = ratings.get(id);
    if (!r || !Array.isArray(r.issues) || !r.issues.every(x => issueTypes.includes(x)) || !r.note?.trim()) {
      throw Error("Missing or invalid blind rating.");
    }
  }
  return ratings;
}

function metrics(group, model, usable) {
  const measured = group.map(s => s.latencyMs).filter(Number.isFinite).sort((a,b) => a-b);
  const usage = {};
  for (const key of ["prompt_tokens","completion_tokens","cached_tokens","reasoning_tokens"]) {
    const counts = group.map(s => s.usage?.[key]).filter(Number.isSafeInteger);
    usage[key] = { receipts: counts.length, sum: counts.length ? counts.reduce((a,b) => a+b, 0) : null };
  }
  const priced = group.map(s => s.usage).filter(u => Number.isSafeInteger(u?.prompt_tokens) && Number.isSafeInteger(u?.completion_tokens));
  const usd = priced.reduce((sum,u) => {
    const cached = u.cached_tokens ?? 0;
    return sum + ((u.prompt_tokens-cached)*model.inputUsdPerMillion +
      cached*(model.cachedInputUsdPerMillion ?? model.inputUsdPerMillion) + u.completion_tokens*model.outputUsdPerMillion)/1e6;
  }, 0);
  const counts = keys => Object.fromEntries([...new Set(keys)].map(k => [k, keys.filter(x => x === k).length]));
  return { planned: group.length, attempted: group.filter(s => s.startedAt).length,
    statuses: counts(group.map(s => s.status)), finishes: counts(group.filter(s => s.startedAt).map(s => s.finishReason ?? "unknown")),
    onTimeHTTP200: group.filter(onTime).length, onTimeStop: group.filter(s => onTime(s) && s.finishReason === "stop").length,
    schemaValid: group.filter(s => s.answer).length, meaningPreserved: group.filter(usable).length,
    measured: measured.length, medianMs: median(measured), p95Ms: measured[Math.ceil(.95*measured.length)-1] ?? null,
    usage, pricedReceipts: priced.length, estimatedUsd: priced.length ? usd : null,
    estimatedUsdPer1000: priced.length ? 1000*usd/priced.length : null };
}

function summary() {
  const ratings = loadRatings();
  const usable = s => !!s.answer && onTime(s) && !ratings.get(s.id).issues.length;
  const result = models.map(model => {
    const group = rows.filter(s => s.modelId === model.id);
    const byPrompt = Object.fromEntries(variants.map(v => [v, metrics(group.filter(s => s.variant === v), model, usable)]));
    const transitions = { gain: [], loss: [], retained: [], neither: [], unknown: [] };
    const deltas = [], hardGains = [], critical = [];
    for (const c of cases) {
      const [current, concise] = variants.map(v => group.find(s => s.caseId === c.id && s.variant === v));
      const transition = !observed(current) || !observed(concise) ? "unknown" :
        usable(current) ? (usable(concise) ? "retained" : "loss") : (usable(concise) ? "gain" : "neither");
      transitions[transition].push(c.id);
      if (transition === "gain" && c.difficulty === "hard") hardGains.push(c.id);
      if (current.answer && concise.answer) deltas.push(concise.length-current.length);
      if (concise.answer && ratings.get(concise.id).issues.some(i => ["new_promise","lost_condition"].includes(i))) critical.push(c.id);
    }
    const medianLengthDelta = median(deltas);
    const decision = transitions.unknown.length ? "inconclusive" :
      hardGains.length && !transitions.loss.length && !critical.length && medianLengthDelta !== null && medianLengthDelta < 0 ?
        "adopt concise" : "retain current";
    return { modelId: model.id, byPrompt, transitions, hardGains, critical, matchedValid: deltas.length, medianLengthDelta, decision };
  });
  return { models: result, adoptShared: result.every(m => m.decision === "adopt concise") };
}
const command = process.argv[2];
if (!["packet","summary"].includes(command)) throw Error("Use packet or summary.");
const result = command === "packet" ? packet() : summary();
console.log(JSON.stringify(result,null,2).replace(/[^\x20-\x7e\n]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0")));
