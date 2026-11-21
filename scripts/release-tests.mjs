import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { activeVersion, checkConfig, checkedBindings, compareBindings, deployedVersion } from "./release-checks.mjs";
import { smoke } from "./release-smoke.mjs";

const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url)));
const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const bindings = [
  { name: "AI", type: "ai" },
  { name: "ANALYSIS_BUDGET", type: "durable_object_namespace", class_name: "AnalysisBudget", namespace_id: "test-only" },
  ...Object.entries(config.env.public.vars).map(([name, text]) => ({ name, type: "plain_text", text })),
];
const legacyId = "5f45d1ff-c248-4eb8-888b-0b6ab687317a";
const secret = { name: "EMOJI_PROXY_KEY", type: "secret_text" };
const view = (bindings, id = legacyId) => ({ id, resources: { bindings } });

test("both sides must have the accepted public settings and the same budget namespace", () => {
  checkConfig(config);
  const current = view([...bindings.toReversed(), secret], id);
  compareBindings(view(bindings), current);
  compareBindings(current, current);
  assert.throws(() => checkedBindings(view(bindings, id), "before"), /proxy secret/);
  assert.throws(() => checkedBindings(view(bindings), "after"), /proxy secret/);
  assert.throws(() => checkedBindings(view([...bindings, secret]), "before"), /proxy secret/);
  for (const extra of [[{ ...secret, type: "plain_text" }], [{ ...secret, name: "OTHER" }], [secret, secret]]) {
    assert.throws(() => checkedBindings(view([...bindings, ...extra], id), "after"), /proxy secret/);
  }
  const changed = structuredClone(bindings);
  changed[1].namespace_id = "different";
  assert.throws(() => compareBindings(view(bindings), view([...changed, secret], id)), /namespace/);
  for (const key of ["AI_MODES", "AI_TONE_MODEL", "AI_DAILY_NEURONS"]) {
    const drifted = structuredClone(config);
    drifted.env.public.vars[key] = "different";
    assert.throws(() => checkConfig(drifted), /configuration/);
    assert.throws(() => checkedBindings(view(bindings.map(b => b.name === key ? { ...b, text: "different" } : b)), "before"), /bindings/);
  }
  for (const changed of [
    { ...config, env: { public: { ...config.env.public, kv_namespaces: [{ binding: "EXTRA", id: "test" }] } } },
    { ...config, migrations: [] },
    { ...config, env: { public: { ...config.env.public, migrations: [] } } },
  ]) assert.throws(() => checkConfig(changed), /migration/);
  assert.throws(() => checkedBindings(view([...bindings, { name: "UNEXPECTED" }]), "before"), /proxy secret/);
});

test("release identity requires the public deploy receipt and a single active version", () => {
  const entry = { type: "deploy", worker_name: "emoji-intelligence", wrangler_environment: "public", version_id: id };
  assert.equal(deployedVersion([{ type: "other" }, entry]), id);
  for (const overrides of [{ version_id: "" }, { worker_name: "preview" }, { wrangler_environment: undefined }]) {
    assert.throws(() => deployedVersion([{ ...entry, ...overrides }]), /receipt/);
  }
  assert.throws(() => deployedVersion([entry, entry]), /receipt/);
  const active = { version_id: id, percentage: 100 };
  assert.equal(activeVersion({ versions: [active] }), id);
  for (const versions of [[], [active, active], [{ ...active, percentage: 50 }]]) {
    assert.throws(() => activeVersion({ versions }), /active/);
  }
});

const html = '<div id="root"></div><script type="module" src="./assets/main-test.js"></script>';
function serve(change = x => x) {
  return async (url, init) => {
    assert.equal(init.redirect, "error");
    if (url.pathname === "/") return new Response(html, { headers: { "Content-Type": "text/html" } });
    if (url.pathname === "/assets/main-test.js") return new Response("test", { headers: { "Content-Type": "text/javascript" } });
    assert.equal(url.pathname, "/api/analyze");
    const { mode, text } = JSON.parse(init.body);
    assert.equal(mode, "checker");
    return Response.json(change({ mode, source: "rules", original: text,
      variants: text.startsWith("Okay ") ? ["Okay"] : [] }));
  };
}

test("smoke checks built assets and both Checker contracts; rejects drift in any field", async () => {
  const reports = [];
  const run = (request, build = html) => smoke("http://127.0.0.1", build, request, line => reports.push(line));
  await run(serve());
  assert.equal(reports.length, 3);
  await assert.rejects(run(serve(), html.replace("main-test", "older")), /homepage/);
  for (const diff of [{ source: "model" }, { original: "altered" }, { variants: ["different"] }, { mode: "tone" }]) {
    await assert.rejects(run(serve(x => ({ ...x, ...diff }))), /Checker/);
  }
  await assert.rejects(run(serve(x => x.original.startsWith("Okay ") ? { ...x, variants: [] } : x)), /acknowledgment/);
  await assert.rejects(run(() => new Response("", { status: 503 })), /503/);
});

test("the signed release probe requires acknowledgement and a rules response", async () => {
  const { verifyProxyKey } = await import("./release-proof.mjs");
  const { randomBytes, createHash, createHmac } = await import("node:crypto");
  const key = randomBytes(32).toString("hex");
  const simulate = (acknowledge, source) => async (url, init) => {
    const body = JSON.parse(init.body);
    const [version, timestamp, client, signature] = init.headers["X-Emoji-Proxy-Assertion"].split(".");
    const bodyDigest = createHash("sha256").update(init.body).digest("hex");
    const fields = [version, init.method, new URL(url).pathname, timestamp, client, bodyDigest];
    assert.equal(signature, createHmac("sha256", Buffer.from(key, "hex")).update(fields.join("\n")).digest("hex"));
    return Response.json({ ...body, original: body.text, variants: ["Okay"], source },
      { headers: acknowledge ? { "X-Emoji-Proxy-Verified": "v1" } : {} });
  };
  await verifyProxyKey(key, simulate(true, "rules"));
  await assert.rejects(verifyProxyKey(key, simulate(false, "rules")), /acknowledge/);
  await assert.rejects(verifyProxyKey(key, simulate(true, "model")), /Checker/);
});
