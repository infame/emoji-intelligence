import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { runEvaluation as collect } from "./inference.mjs";

const defaultVersion = fileURLToPath(new URL("./v1/", import.meta.url));
class PreflightError extends Error {}

async function verifyAssignment(outDir, versionDir) {
  if (!outDir) throw new PreflightError("Live mode requires --out DIR.");
  let bytes, checksum;
  try {
    bytes = await readFile(join(outDir, "orientation.json"));
    checksum = await readFile(join(outDir, "orientation.sha256"), "utf8");
  } catch {
    throw new PreflightError("Missing blind assignment or checksum. Run compare.mjs assign before inference.");
  }
  if (checksum !== createHash("sha256").update(bytes).digest("hex") + "\n") {
    throw new PreflightError("Blind assignment differs from its frozen checksum.");
  }
  let key;
  try { key = JSON.parse(bytes); }
  catch { throw new PreflightError("Invalid blind assignment JSON."); }
  const settings = JSON.parse(await readFile(join(versionDir, "settings.json"), "utf8"));
  const cases = JSON.parse(await readFile(join(versionDir, "cases.json"), "utf8")).filter(c => c.difficulty !== "control");
  const ids = settings.models.map(m => m.id);
  if (!key || typeof key !== "object" || Array.isArray(key) || Object.keys(key).length !== cases.length ||
    !cases.every(c => Object.hasOwn(key, c.id) && ids.includes(key[c.id]))) {
    throw new PreflightError("Blind assignment must cover every scored case exactly once with a candidate ID.");
  }
  for (const locale of ["en", "ru"]) {
    const local = cases.filter(c => c.locale === locale);
    if (!ids.every(id => local.filter(c => key[c.id] === id).length === 6)) {
      throw new PreflightError("Blind assignment must put each candidate first six times per locale.");
    }
  }
}

export async function runEvaluation(options = {}) {
  if (options.mode === "live") await verifyAssignment(options.outDir, options.versionDir ?? defaultVersion);
  return collect(options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      out: { type: "string" }, "available-neurons": { type: "string" }, limit: { type: "string" },
    } });
    if (positionals.length !== 1) throw new PreflightError("Use dry-run or live.");
    const mode = positionals[0];
    const state = await runEvaluation({ mode, outDir: values.out,
      availableNeurons: values["available-neurons"] === undefined ? undefined : Number(values["available-neurons"]),
      limit: values.limit === undefined ? undefined : Number(values.limit),
      ...(mode === "live" && { token: process.env.CLOUDFLARE_API_TOKEN, accountId: process.env.CLOUDFLARE_ACCOUNT_ID }),
    });
    const counts = { pending: 0, in_flight: 0, ok: 0, invalid: 0, http_error: 0, timeout: 0, network_error: 0 };
    for (const slot of state.slots) counts[slot.status]++;
    console.log(JSON.stringify({ version: state.version, controls: state.controls.length,
      projectedNeurons: state.projectedNeurons, counts, stopReason: state.stopReason }));
  } catch (error) {
    const safe = error instanceof PreflightError || error?.constructor?.name === "EvaluationError";
    console.error(safe ? error.message : "Evaluation failed. Check arguments, input files and run directory.");
    process.exitCode = 1;
  }
}
