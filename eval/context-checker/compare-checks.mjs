import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { runEvaluation } from "./runner.mjs";

test("blind packet excludes missing pairs; unblinding retains failures, ties and actual cost coverage", async t => {
  const dir = mkdtempSync(join(tmpdir(), "checker-compare-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  function exec(command) {
    return spawnSync(process.execPath,[new URL("./compare.mjs",import.meta.url).pathname,command,dir],{encoding:"utf8"});
  }
  assert.equal(exec("assign").status, 0);
  const key = JSON.parse(readFileSync(join(dir,"orientation.json")));
  const run = await runEvaluation();
  const model = run.settings.models[0];
  for (const s of run.slots.filter(s=>s.caseId==="en01")) {
    Object.assign(s,{status:"ok",content:JSON.stringify({readings:["Possible acknowledgment"],rewrite:"Okay"}),
      httpStatus:200,latencyMs:32,usage:{prompt_tokens:100,completion_tokens:50,cached_tokens:20,total_tokens:150}});
  }
  const bad = run.slots.find(s=>s.caseId==="en02" && s.modelId===model.id);
  Object.assign(bad,{status:"invalid",httpStatus:200,latencyMs:72,content:"broken"});
  Object.assign(run.slots.find(s=>s.caseId==="en03" && s.modelId===model.id), {
    status:"timeout",httpStatus:200,latencyMs:60000
  });
  writeFileSync(join(dir,"run.json"),JSON.stringify(run));
  const packet = JSON.parse(exec("packet").stdout);
  assert.equal(packet.length,1);
  assert.deepEqual(Object.keys(packet[0]).sort(),["A","B","audience","context","difficulty","expected","id","locale","message"].sort());
  const flags = {grounded_tone:true,calibrated_certainty:true,preserves_intent:true,viable_rewrite:true};
  const grade = {id:"en01",A:flags,B:flags,preference:"tie",reason:"Both preserve the acknowledgment."};
  writeFileSync(join(dir,"grades.jsonl"),JSON.stringify(grade)+"\n");
  writeFileSync(join(dir,"graded-packet.sha256"),exec("packet-hash").stdout);
  const summary = JSON.parse(exec("summary").stdout);
  assert.equal(summary.semantic[key.en01].en.ties,1);
  assert.equal(summary.operating[model.id].priced,1);
  assert.equal(summary.operating[model.id].p95Ms,72);
  assert.equal(summary.operating[model.id].tokens.prompt_tokens.reported,1);
  assert.deepEqual(summary.operating[model.id].byStatus.invalid,["en02"]);
  assert(Math.abs(summary.operating[model.id].estimatedUsdPer1000 - 0.197) < 1e-12);
  writeFileSync(join(dir,"grades.jsonl"),JSON.stringify({...grade,preference:"A"}));
  assert.notEqual(exec("summary").status,0);
  run.fingerprints["cases.json"] = "changed";
  writeFileSync(join(dir,"run.json"),JSON.stringify(run));
  assert.notEqual(exec("packet").status,0);
});
