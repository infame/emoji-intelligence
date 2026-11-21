import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const worker = "emoji-intelligence";
const publicVariables = {
  AI_MODES: "tone",
  AI_TONE_MODEL: "@cf/qwen/qwen3.8-27b",
  AI_DAILY_NEURONS: "1000",
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const json = path => JSON.parse(readFileSync(path, "utf8"));
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

export function checkConfig(config) {
  // An unrecognized binding or migration must be reviewed before Wrangler can apply it.
  const knownKeys = (object, allowed) => Object.keys(object).every(key => allowed.includes(key));
  const target = config.env.public;
  requireValue(knownKeys(config, ["$schema", "name", "main", "compatibility_date", "vars",
    "durable_objects", "migrations", "env", "assets", "observability"]) &&
    knownKeys(target, ["name", "ai", "observability", "vars", "durable_objects"]) &&
    isDeepStrictEqual(config.migrations, [{ tag: "v1-analysis-budget", new_sqlite_classes: ["AnalysisBudget"] }]) &&
    isDeepStrictEqual(config.assets, { directory: "./dist", run_worker_first: ["/api/*"] }),
    "Unreviewed public configuration, assets or migration.");
  requireValue(target.name === worker && isDeepStrictEqual(target.vars, publicVariables) &&
    isDeepStrictEqual(target.ai, { binding: "AI" }) && isDeepStrictEqual(target.durable_objects,
      { bindings: [{ name: "ANALYSIS_BUDGET", class_name: "AnalysisBudget" }] }), "Public target configuration has changed.");
}

export function activeVersion(status) {
  const [active] = status.versions;
  requireValue(status.versions.length === 1 && active.percentage === 100 && uuid.test(active.version_id),
    "Expected one active Worker version at 100%.");
  return active.version_id;
}

export function deployedVersion(records) {
  const deployments = records.filter(record => record.type === "deploy");
  const [item] = deployments;
  requireValue(deployments.length === 1 && item.worker_name === worker && item.wrangler_environment === "public" &&
    uuid.test(item.version_id), "Missing or unexpected Wrangler deploy receipt.");
  return item.version_id;
}

export function checkedBindings(version) {
  const bindings = version.resources.bindings;
  const find = name => bindings.find(binding => binding.name === name);
  const budget = find("ANALYSIS_BUDGET");
  requireValue(bindings.length === 5 && find("AI")?.type === "ai" &&
    budget?.type === "durable_object_namespace" && budget.class_name === "AnalysisBudget" &&
    typeof budget.namespace_id === "string" && budget.namespace_id.length > 0 &&
    Object.entries(publicVariables).every(([key, value]) =>
      find(key)?.type === "plain_text" && find(key).text === value), "Unexpected live public bindings.");
  return bindings.toSorted((a, b) => a.name.localeCompare(b.name));
}

export function compareBindings(before, after) {
  requireValue(isDeepStrictEqual(checkedBindings(before), checkedBindings(after)),
    "Binding definitions or budget namespace changed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, file, other] = process.argv.slice(2);
  switch (command) {
    case "config": checkConfig(json(file)); break;
    case "active": console.log(activeVersion(json(file))); break;
    case "receipt": console.log(deployedVersion(readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line)))); break;
    case "bindings": {
      const version = json(file);
      requireValue(uuid.test(other) && version.id === other, "Active version identity mismatch.");
      checkedBindings(version);
      break;
    }
    case "portfolio-key": {
      const { proxyPublicKeyHex } = await import("../src/proxy-public-key.ts");
      requireValue(/^[0-9a-f]{64}$/.test(proxyPublicKeyHex), "Configure the reviewed portfolio public key before release.");
      break;
    }
    case "compare": compareBindings(json(file), json(other)); break;
    default: throw new Error("Unknown release check.");
  }
}
