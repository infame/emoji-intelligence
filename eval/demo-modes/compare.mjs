import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeModelContent } from "../../src/model-output.ts";
import cases from "./cases.json" with { type: "json" };
import design from "./design.json" with { type: "json" };

const file = name => readFileSync(new URL(name, import.meta.url), "utf8");
const hash = data => createHash("sha256").update(data).digest("hex");
for (const [path, fingerprint] of Object.entries(design.fingerprints)) {
  if (hash(readFileSync(new URL(path, import.meta.url))) !== fingerprint) throw Error("Frozen input differs: " + path);
}
const run = JSON.parse(file("run.json"));
if (run.planSha256 !== hash(file("design.json")) || run.slots.length !== design.slots.length) {
  throw Error("Run does not match the frozen design.");
}
const answers = run.slots.map((slot, index) => {
  const plan = design.slots[index];
  if (["caseId", "modelId", "requestHash"].some(key => slot[key] !== plan[key])) throw Error("Unexpected receipt.");
  const item = cases.find(entry => entry.id === slot.caseId);
  const answer = slot.status === "received" && slot.httpStatus === 200 && slot.finishReason === "stop" && slot.latencyMs <= design.timeoutMs
    ? decodeModelContent(item.request, slot.content) : undefined;
  const blindId = hash(JSON.stringify([slot.caseId, slot.modelId, slot.content])).slice(0, 16);
  return { item, slot, answer, blindId };
});
const command = process.argv[2];
const print = data => console.log(JSON.stringify(data, null, 2).replace(/[^\x20-\x7e\n]/g,
  char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")));
if (command === "packet") {
  print(answers.filter(x => x.answer).map(({ item, answer, blindId }) => ({
    id: blindId, input: item.request, anchor: item.anchor, answer
  })).sort((a, b) => a.id.localeCompare(b.id)));
} else if (command === "summary") {
  const grades = JSON.parse(file("grades.json"));
  if (new Set(grades.map(g => g.id)).size !== grades.length || grades.length !== answers.filter(x => x.answer).length) {
    throw Error("Each usable response needs one blind grade.");
  }
  const completeBlock = answers.every(({ slot }) => !["pending", "in_flight"].includes(slot.status));
  const rows = [];
  for (const mode of ["checker", "composer", "tone"]) {
    for (const model of new Set(design.slots.map(s => s.modelId))) {
      const cells = answers.filter(({ item, slot }) => item.request.mode === mode && slot.modelId === model);
      let valid = 0, pass = 0, material = 0;
      const passedLocales = new Set();
      for (const cell of cells.filter(c => c.answer)) {
        valid++;
        const grade = grades.find(g => g.id === cell.blindId);
        if (!grade || typeof grade.pass !== "boolean" || typeof grade.materialError !== "boolean" ||
            !grade.note || (grade.pass && grade.materialError)) throw Error("Invalid grade.");
        if (grade.materialError) material++;
        if (grade.pass) { pass++; passedLocales.add(cell.item.request.locale); }
      }
      const observed = cells.filter(c => !["in_flight", "pending"].includes(c.slot.status)).length;
      const times = cells.map(c => c.slot.latencyMs).filter(Number.isFinite).sort((a,b) => a-b);
      rows.push({ mode, model, planned: cells.length, observed, valid, pass, material,
        p95Ms: times[Math.ceil(times.length * 0.95) - 1] ?? null,
        eligible: completeBlock && observed === cells.length && pass >= 3 && passedLocales.size === 2 && material === 0 });
    }
  }
  print(rows);
} else throw Error("Use packet or summary.");
