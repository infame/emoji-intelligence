// A successful rules response alone would also pass on the old, unsigned Worker.
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const target = "https://emoji-intelligence.emoji-intelligence.workers.dev/api/analyze";
export async function verifyProxyKey(key, request = fetch, now = new Date()) {
  const hash = value => createHash("sha256").update(value).digest("hex");
  const client = hash(now.toISOString().slice(0, 10) + ":192.0.2.1");
  const stamp = String(Math.floor(now.getTime() / 1000));
  const body = JSON.stringify({ mode: "checker", text: "Okay \u{1f642}" });
  const fields = ["v1", "POST", "/api/analyze", stamp, client, hash(body)];
  const mac = createHmac("sha256", Buffer.from(key, "hex")).update(fields.join("\n")).digest("hex");
  const response = await request(target, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000), body,
    headers: { "Content-Type": "application/json", "X-Emoji-Proxy-Assertion": ["v1", stamp, client, mac].join(".") },
  });
  if (response.status !== 200 || response.headers.get("X-Emoji-Proxy-Verified") !== "v1") {
    throw Error("Worker did not acknowledge the configured proxy key.");
  }
  const result = await response.json();
  if (result.mode !== "checker" || result.source !== "rules" || result.original !== JSON.parse(body).text ||
    !Array.isArray(result.variants) || result.variants.length !== 1 || result.variants[0] !== "Okay") {
    throw Error("Unexpected signed Checker response.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [keyFile, snapshot] = process.argv.slice(2);
  // The caller has already validated this snapshot. Only the pinned five-binding release lacks a key.
  if (!snapshot || JSON.parse(readFileSync(snapshot, "utf8")).resources.bindings.some(b => b.name === "EMOJI_PROXY_KEY")) {
    await verifyProxyKey(JSON.parse(readFileSync(keyFile, "utf8")).EMOJI_PROXY_KEY);
    console.log("Worker acknowledged the signed Checker request; rules response verified.");
  }
}
