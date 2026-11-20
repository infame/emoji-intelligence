import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { modelRequest } from "../../src/model-contract.ts";
import cases from "./cases.json" with { type: "json" };
import settings from "../context-checker/v1/settings.json" with { type: "json" };

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const fingerprints = Object.fromEntries(
  ["./cases.json", "./protocol.md", "../context-checker/v1/settings.json", "../../src/data/analysis-prompts.json",
    "../../src/model-contract.ts", "../../src/model-output.ts", "../../src/emoji-parser.ts",
    "../../src/data/emoji-18.0.json"].map(
    path => [path, hash(readFileSync(new URL(path, import.meta.url)))]
  )
);

const order = [cases[0], cases[6], cases[3], cases[4], cases[1], cases[7], cases[2], cases[5]];
const slots = order.flatMap((entry, i) => {
  const models = i % 2 ? settings.models.toReversed() : settings.models;
  return models.map(model => {
    const request = { model: model.id, ...modelRequest(entry.request) };
    const inputAllowance = Buffer.byteLength(JSON.stringify(request.messages)) + 256;
    const reservedNeurons = Math.ceil((inputAllowance * model.inputNeuronsPerMillion +
      request.max_completion_tokens * model.outputNeuronsPerMillion) / 1e6);
    return { caseId: entry.id, modelId: model.id, requestHash: hash(JSON.stringify(request)), reservedNeurons };
  });
});

const plan = {
  fingerprints, timeoutMs: 60000, maxAttempts: 1, dailyCeiling: 9000,
  projectedNeurons: slots.reduce((sum, slot) => sum + slot.reservedNeurons, 0), slots
};
console.log(JSON.stringify(plan, null, 2));
