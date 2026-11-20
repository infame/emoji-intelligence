import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const design = read("./design.json");
const settings = read("../v1/settings.json");
const cases = read("../v1/cases.json");
const { slots } = read("./run.json");
const observations = slots.map((slot, index) => {
  const planned = design.order[index];
  if (!planned || planned.caseId !== slot.caseId || planned.cap !== slot.cap ||
      settings.models[planned.modelIndex].id !== slot.modelId) throw Error("Receipt differs from the planned order.");
  const answerId = createHash("sha256")
    .update(JSON.stringify([slot.caseId, slot.cap, slot.modelId, slot.content])).digest("hex").slice(0, 12);
  return { ...slot, answerId };
});
if (observations.length !== design.order.length) throw Error("Missing planned cells.");
const valid = observations.filter(s => s.status === "ok");
const observed = s => !["pending", "in_flight"].includes(s.status);
const onTime = s => s.status === "ok" && s.latencyMs !== null && s.latencyMs <= settings.timeoutMs;

function packet() {
  return valid.map(({ caseId, content, answerId }) => {
    const { locale, message, audience, context, expected } = cases.find(c => c.id === caseId);
    return { answerId, locale, message, audience, context, expected, answer: JSON.parse(content) };
  }).sort((a, b) => a.answerId.localeCompare(b.answerId));
}

function semanticRatings() {
  const rows = read("./ratings.json");
  const ratings = new Map(rows.map(row => [row.answerId, row]));
  if (ratings.size !== rows.length || rows.length !== valid.length) throw Error("Incomplete answer ratings.");
  for (const s of valid) {
    const row = ratings.get(s.answerId);
    if (!row || !["unsupportedCertainty", "ungroundedReading", "changedFacts"].every(k => typeof row[k] === "boolean") ||
        !row.note?.trim()) throw Error("Missing semantic screen.");
  }
  return ratings;
}

function metrics(model, cap) {
  const group = observations.filter(s => s.modelId === model.id && s.cap === cap);
  const times = group.flatMap(s => Number.isFinite(s.latencyMs) ? [s.latencyMs] : []).sort((a, b) => a - b);
  const receipts = group.map(s => s.usage).filter(u => Number.isSafeInteger(u?.prompt_tokens) && Number.isSafeInteger(u?.completion_tokens));
  const usage = Object.fromEntries(["prompt_tokens", "completion_tokens", "total_tokens", "cached_tokens", "reasoning_tokens"].map(key => {
    const counts = group.map(s => s.usage?.[key]).filter(Number.isSafeInteger);
    return [key, { reported: counts.length, sum: counts.length ? counts.reduce((a, b) => a + b, 0) : null }];
  }));
  const finishes = Object.create(null);
  const statuses = Object.create(null);
  for (const s of group) {
    statuses[s.status] = (statuses[s.status] ?? 0) + 1;
    if (s.startedAt) {
      const finish = s.finishReason ?? "unknown";
      finishes[finish] = (finishes[finish] ?? 0) + 1;
    }
  }
  const cost = receipts.reduce((total, u) => {
    const cached = u.cached_tokens ?? 0;
    return total + ((u.prompt_tokens - cached) * model.inputUsdPerMillion +
      cached * (model.cachedInputUsdPerMillion ?? model.inputUsdPerMillion) + u.completion_tokens * model.outputUsdPerMillion) / 1e6;
  }, 0);
  return { model: model.id, cap, planned: group.length, attempted: group.filter(s => s.startedAt).length,
    valid: statuses.ok ?? 0, statuses, finishes, latencyCount: times.length, p95Ms: times.at(Math.ceil(0.95 * times.length) - 1) ?? null,
    receiptCount: receipts.length, usage,
    estimatedUsd: receipts.length ? cost : null, usdPer1000PricedCalls: receipts.length ? 1000 * cost / receipts.length : null };
}

function summary() {
  const ratings = semanticRatings();
  const usable = s => {
    if (!onTime(s)) return false;
    const r = ratings.get(s.answerId);
    return !(r.unsupportedCertainty || r.changedFacts || r.ungroundedReading);
  };
  const pairs = design.caseIds.map(caseId => {
    const atCap = cap => {
      const cells = settings.models.map(m => observations.find(s => s.caseId === caseId && s.cap === cap && s.modelId === m.id));
      return { cells: cells.map(s => [s.status, s.finishReason, s.status === "ok" ? s.answerId : null]),
        observed: cells.every(observed), complete: cells.every(onTime), usable: cells.every(usable) };
    };
    return { caseId, low: atCap(640), high: atCap(1280) };
  });
  const totals = key => ({ observed: pairs.filter(p => p[key].observed).length,
    complete: pairs.filter(p => p[key].complete).length, usable: pairs.filter(p => p[key].usable).length });
  const fullyObserved = pairs.every(p => p.low.observed && p.high.observed);
  const subset = difficulty => pairs.filter(p => cases.find(c => c.id === p.caseId).difficulty === difficulty);
  const hard = subset("hard");
  const newlyComplete = pairs.filter(p => !p.low.complete && p.high.complete && p.low.observed && p.high.observed);
  const decisionChecks = {
    recoveredUsableHardPairInEachLocale: ["en", "ru"].every(locale => hard.some(p =>
      cases.find(c => c.id === p.caseId).locale === locale && !p.low.complete && p.high.usable)),
    keptCompleteAndUsableHardPairs: hard.every(p => (!p.low.complete || p.high.complete) && (!p.low.usable || p.high.usable)),
    keptBothOrdinaryPairsComplete: subset("ordinary").every(p => p.low.complete && p.high.complete),
    newlyCompletePairsPassScreen: newlyComplete.every(p => p.high.usable),
  };
  const decision = !fullyObserved ? "inconclusive" : Object.values(decisionChecks).every(Boolean) ? "positive" : "mixed";
  return { metrics: settings.models.flatMap(m => [640, 1280].map(cap => metrics(m, cap))),
    totals: { 640: totals("low"), 1280: totals("high") }, pairs, fullyObserved, decisionChecks, decision };
}

const command = process.argv[2];
if (!["packet", "summary"].includes(command)) throw Error("Choose packet or summary.");
const result = command === "packet" ? packet() : summary();
console.log(JSON.stringify(result, null, 2).replace(/[^\x20-\x7e\n]/g, c =>
  "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")));
