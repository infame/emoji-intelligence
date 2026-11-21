import { appendFileSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const origin = "https://emoji-intelligence.emoji-intelligence.workers.dev";
const face = "\u{1F642}";

export async function smoke(base, builtHtml, request = fetch, report = console.log) {
  const asset = builtHtml.match(/<script\b[^>]*\bsrc="(\.?\/assets\/[\w.-]+\.js)"/)?.[1];
  if (!asset) throw new Error("Built homepage is missing its entry script.");
  async function get(path, init = {}) {
    const response = await request(new URL(path, base), {
      ...init, redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    if (response.status !== 200) throw new Error(`Smoke check ${path} returned HTTP ${response.status}.`);
    return response;
  }

  const home = await get("/");
  const html = await home.text();
  if (!home.headers.get("content-type")?.includes("text/html") ||
    !html.includes('id="root"') || !html.includes(`src="${asset}"`)) {
    throw new Error("Public homepage does not reference the built app.");
  }
  const js = await get(asset);
  if (!js.headers.get("content-type")?.includes("javascript") || !(await js.arrayBuffer()).byteLength) {
    throw new Error("Built entry script is unavailable.");
  }
  report("Homepage and built JavaScript entry returned HTTP 200.");
  // Exercise a rejected proof with a rules-based mode, so smoke checks need no signing key or AI.
  const stamp = Math.floor(Date.now() / 1000);
  const invalidProof = ["v2", stamp, "0".repeat(64), "0".repeat(128)].join(".");
  for (const [label, prefix, variants, assertion] of [
    ["Requested reply symbol", "Please reply with", []],
    ["Neutral acknowledgment", "Okay", ["Okay"]],
    ["Invalid portfolio assertion", "Okay", ["Okay"], invalidProof],
  ]) {
    const text = prefix + " " + face;
    const headers = new Headers({ "Content-Type": "application/json" });
    if (assertion) headers.set("X-Emoji-Proxy-Assertion", assertion);
    const response = await get("/api/analyze", { method: "POST", headers,
      body: JSON.stringify({ mode: "checker", text }) });
    if (response.headers.has("X-Emoji-Proxy-Verified")) throw new Error(label + ": unexpected signature acknowledgement.");
    const result = await response.json();
    if (result.mode !== "checker" || result.source !== "rules" || result.original !== text ||
      !isDeepStrictEqual(result.variants, variants)) throw new Error(`${label}: incorrect Checker result.`);
    report(`${label}: HTTP 200, rules, original and variants verified.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2] ?? origin;
  if (base !== origin && !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error("Unknown smoke target.");
  await smoke(base, readFileSync("dist/index.html", "utf8"), fetch, message => {
    console.log(message);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + "\n\n");
  });
}
