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

// The last verified five-binding release is the only permitted starting point for this migration.
const legacyVersion = "5f45d1ff-c248-4eb8-888b-0b6ab687317a";
const proxySecret = "EMOJI_PROXY_KEY";

export function checkedBindings(version, phase) {
  requireValue(phase === "before" || phase === "after", "Missing release phase.");
  const bindings = version.resources.bindings;
  const find = name => bindings.find(binding => binding.name === name);
  const budget = find("ANALYSIS_BUDGET");
  const legacy = phase === "before" && version.id === legacyVersion;
  const signingKey = find(proxySecret);
  requireValue(legacy ? bindings.length === 5 && !signingKey :
    bindings.length === 6 && signingKey?.type === "secret_text", "Unexpected proxy secret binding.");
  requireValue(find("AI")?.type === "ai" &&
    budget?.type === "durable_object_namespace" && budget.class_name === "AnalysisBudget" &&
    typeof budget.namespace_id === "string" && budget.namespace_id.length > 0 &&
    Object.entries(publicVariables).every(([key, value]) =>
      find(key)?.type === "plain_text" && find(key).text === value), "Unexpected live public bindings.");
  return bindings.toSorted((a, b) => a.name.localeCompare(b.name));
}

export function compareBindings(before, after) {
  const original = checkedBindings(before, "before");
  const current = checkedBindings(after, "after");
  const comparable = before.id === legacyVersion ? current.filter(b => b.name !== proxySecret) : current;
  requireValue(isDeepStrictEqual(original, comparable),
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
      const expectedId = process.argv[5];
      requireValue(uuid.test(expectedId) && version.id === expectedId, "Active version identity mismatch.");
      checkedBindings(version, other);
      break;
    }
    case "compare": compareBindings(json(file), json(other)); break;
    default: throw new Error("Unknown release check.");
  }
}
