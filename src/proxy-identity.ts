// The two entry points use the same UTC-day key for the existing Durable Object counter.
function canonicalIP(ip: string | null): string | undefined {
  if (!ip || !/^[0-9a-f:.]+$/i.test(ip)) return;
  if (!ip.includes(":")) {
    const parts = ip.split(".");
    if (parts.length === 4 && parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255)) return ip;
    return;
  }
  try {
    const address = new URL("http://[" + ip + "]/").hostname.slice(1, -1);
    const mapped = /^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/.exec(address);
    if (!mapped) return address;
    const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16);
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
  } catch { return; }
}

const encoder = new TextEncoder();
async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const result = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(result, byte => byte.toString(16).padStart(2, "0")).join("");
}

function signatureMessage(target: string, timestamp: string, clientKey: string, bodyHash: string) {
  return ["v2", "POST", target, timestamp, clientKey, bodyHash].join("\n");
}

function hexBytes(value: string) {
  return Uint8Array.from(value.match(/../g)!, pair => parseInt(pair, 16));
}

type Identity = { kind: "direct" | "verified" | "rules"; clientKey?: string };

export async function visitorIdentity(request: Request, body: Uint8Array<ArrayBuffer>, publicKeyHex: string): Promise<Identity> {
  const assertion = request.headers.get("x-emoji-proxy-assertion");
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  if (assertion === null) {
    const ip = canonicalIP(request.headers.get("CF-Connecting-IP"));
    return { kind: "direct", clientKey: ip && await digest(encoder.encode(day + ":" + ip)) };
  }
  // A mounted request always carries an assertion or the rules-only marker. Never use its egress IP.
  const parts = /^v2\.(\d{10})\.([0-9a-f]{64})\.([0-9a-f]{128})$/.exec(assertion);
  const url = new URL(request.url);
  if (!parts || !/^[0-9a-f]{64}$/.test(publicKeyHex) || request.method !== "POST" ||
      url.pathname !== "/api/analyze") return { kind: "rules" };
  const [, timestamp, clientKey, signature] = parts;
  const signedAt = Number(timestamp) * 1000;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 30 ||
      new Date(signedAt).toISOString().slice(0, 10) !== day) return { kind: "rules" };

  try {
    const key = await crypto.subtle.importKey("raw", hexBytes(publicKeyHex), "Ed25519", false, ["verify"]);
    const message = signatureMessage(url.pathname + url.search, timestamp, clientKey, await digest(body));
    if (await crypto.subtle.verify("Ed25519", key, hexBytes(signature), encoder.encode(message))) {
      return { kind: "verified", clientKey };
    }
  } catch {
    // Invalid keys and unavailable verification both leave the request on local rules.
  }
  return { kind: "rules" };
}

// Enforce the limit while reading, including streams without a trustworthy Content-Length.
export async function analysisBytes(request: Request) {
  const limit = 16 * 1024;
  if (Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const buffer = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return buffer.subarray(0, length);
      if (length + value.length > limit) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, length);
      length += value.length;
    }
  } finally { reader.releaseLock(); }
}
