import assert from "node:assert/strict";
import { randomInt, createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
const [command, folder = join(here, "results/v1")] = process.argv.slice(2);
const dir = resolve(folder);
const json = file => JSON.parse(readFileSync(file, "utf8"));
const cases = json(join(here, "v1/cases.json")).filter(row => row.difficulty !== "control");
const settings = json(join(here, "v1/settings.json"));
const ids = settings.models.map(model => model.id);
const dimensions = ["grounded_tone", "calibrated_certainty", "preserves_intent", "viable_rewrite"];
const file = name => join(dir, name);
const ascii = obj => JSON.stringify(obj, null, 2).replace(/[^\x00-\x7f]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const digest = value => createHash("sha256").update(ascii(value)).digest("hex");

function createKey() {
  assert(!existsSync(file("run.json")), "Assign positions before inference");
  mkdirSync(dir, { recursive: true });
  const key = {};
  for (const locale of ["en", "ru"]) {
    const group = cases.filter(c => c.locale === locale);
    assert.equal(group.length, 12);
    const positions = Array.from({ length: group.length }, (_, i) => ids[i % 2]);
    for (let i = positions.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    group.forEach((c, i) => { key[c.id] = positions[i]; });
  }
  const serialized = ascii(key) + "\n";
  writeFileSync(file("orientation.json"), serialized, { flag: "wx" });
  writeFileSync(file("orientation.sha256"), createHash("sha256").update(serialized).digest("hex") + "\n", { flag: "wx" });
}

function loadStudy() {
  const run = json(file("run.json"));
  const keyBytes = readFileSync(file("orientation.json"));
  assert.equal(createHash("sha256").update(keyBytes).digest("hex"),
    readFileSync(file("orientation.sha256"), "utf8").trim(), "Blind orientation drift");
  const key = JSON.parse(keyBytes);
  for (const name of ["cases.json", "prompt.txt", "protocol.md", "settings.json"]) {
    const hash = createHash("sha256").update(readFileSync(join(here,"v1",name))).digest("hex");
    assert.equal(hash, run.fingerprints[name], "Frozen file differs: " + name);
  }
  assert.deepEqual(run.settings, settings);
  assert.equal(run.slots.length, cases.length * ids.length);
  assert.equal(Object.keys(key).length, cases.length);
  const pairs = [];
  for (const c of cases) {
    const order = [key[c.id], ids.find(id => id !== key[c.id])];
    assert(ids.includes(order[0]));
    const arms = order.map(model => {
      const matches = run.slots.filter(s => s.caseId === c.id && s.modelId === model);
      assert.equal(matches.length, 1);
      return matches[0];
    });
    if (arms.every(s => s.status === "ok")) {
      pairs.push({ ...c, A: JSON.parse(arms[0].content), B: JSON.parse(arms[1].content) });
    }
  }
  for (const locale of ["en", "ru"]) {
    assert.equal(cases.filter(c => c.locale === locale && key[c.id] === ids[0]).length, 6);
  }
  return { run, key, pairs };
}

function preference(a,b) {
  for (const fields of [["calibrated_certainty","preserves_intent"],["grounded_tone","viable_rewrite"]]) {
    const diff = fields.reduce((total,k) => total + Number(a[k]) - Number(b[k]), 0);
    if (diff !== 0) return diff > 0 ? "A" : "B";
  }
  return "tie";
}

function operating(slots, model) {
  const attempted = slots.filter(s => s.status !== "pending");
  const latencies = slots.filter(s => s.httpStatus === 200 && ["ok","invalid"].includes(s.status) && Number.isFinite(s.latencyMs))
    .map(s => s.latencyMs).sort((a,b) => a-b);
  const tokens = {};
  for (const name of ["prompt_tokens","completion_tokens","cached_tokens","reasoning_tokens","total_tokens"]) {
    const values = attempted.map(s => s.usage?.[name]).filter(Number.isFinite);
    tokens[name] = { reported:values.length, sum:values.length ? values.reduce((a,b)=>a+b,0) : null };
  }
  const priced = attempted.filter(({usage:u}) => Number.isFinite(u?.prompt_tokens) && Number.isFinite(u?.completion_tokens));
  const usd = priced.reduce((sum, {usage:u}) => {
    const cached = u.cached_tokens ?? 0;
    return sum + ((u.prompt_tokens-cached)*model.inputUsdPerMillion + cached*(model.cachedInputUsdPerMillion ?? model.inputUsdPerMillion) + u.completion_tokens*model.outputUsdPerMillion)/1e6;
  },0);
  const byStatus = {};
  for (const s of slots) (byStatus[s.status] ??= []).push(s.caseId);
  return { byStatus, attempted:attempted.length, latencySamples:latencies.length,
    p95Ms:latencies[Math.ceil(latencies.length*0.95)-1] ?? null, tokens,
    priced:priced.length, estimatedUsd:priced.length ? usd : null,
    estimatedUsdPer1000:priced.length ? usd*1000/priced.length : null,
    unknownCacheSplits:priced.filter(s=>s.usage.cached_tokens == null).length };
}

function summarize({run,key,pairs}) {
  const summary = { controls:run.controls, stopReason:run.stopReason, completePairs:pairs.length,
    pairCounts:Object.fromEntries(["en","ru"].map(l=>[l,pairs.filter(p=>p.locale===l).length])),
    operating:Object.fromEntries(settings.models.map(m=>[m.id,operating(run.slots.filter(s=>s.modelId===m.id),m)])) };
  if (!existsSync(file("grades.jsonl"))) return {...summary, semantic:null};
  const grades = readFileSync(file("grades.jsonl"),"utf8").trim().split("\n").filter(Boolean).map(s=>JSON.parse(s));
  assert.deepEqual(grades.map(g=>g.id).sort(),pairs.map(p=>p.id).sort());
  assert.equal(readFileSync(file("graded-packet.sha256"),"utf8").trim(),digest(pairs),"Blind packet drift");
  const semantic = {};
  for (const g of grades) {
    const locale = pairs.find(p=>p.id===g.id).locale;
    assert.equal(typeof g.reason,"string"); assert(g.reason.trim());
    for(const arm of ["A","B"]){
      assert.deepEqual(Object.keys(g[arm]).sort(),[...dimensions].sort());
      for (const field of dimensions) assert.equal(typeof g[arm][field],"boolean");
    }
    assert.equal(g.preference,preference(g.A,g.B));
    for (const arm of ["A","B"]) {
      const model = arm==="A" ? key[g.id] : ids.find(id=>id!==key[g.id]);
      const byLocale = semantic[model] ??= {};
      const group = byLocale[locale] ??= {pairs:0,wins:0,losses:0,ties:0,
        failures:Object.fromEntries(dimensions.map(d=>[d,[]]))};
      group.pairs++;
      group[g.preference==="tie"?"ties":g.preference===arm?"wins":"losses"]++;
      for (const d of dimensions) if (!g[arm][d]) group.failures[d].push(g.id);
    }
  }
  return {...summary,semantic};
}

if(command==="assign") createKey();
else if(command==="packet" || command==="summary" || command==="packet-hash") {
  const study=loadStudy();
  console.log(command==="packet-hash"?digest(study.pairs):ascii(command==="packet"?study.pairs:summarize(study)));
} else throw new Error("Usage: node compare.mjs assign|packet|packet-hash|summary [run-directory]");
