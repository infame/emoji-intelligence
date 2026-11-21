import { Hono } from "hono";
import { routePath } from "hono/route";
import { analysisBytes, visitorIdentity } from "./proxy-identity";
import { proxyPublicKeyHex } from "./proxy-public-key";
import { readInput, type AnalysisInput } from "./analysis-input";
import { localAnalysis, type AnalysisResult } from "./analysis-rules";
import { analyzeWithModel, type AnalysisBindings, type ModelFallback } from "./model-adapter";
export { AnalysisBudget } from "./analysis-budget";
import { getEntry, searchEntries, type CatalogLocale } from "./catalog";

interface RequestVariables {
  locale: CatalogLocale;
  mode?: AnalysisInput["mode"];
  source?: AnalysisResult["source"];
  fallback?: ModelFallback;
}

function routeCategory(template: string) {
  switch (template) {
    case "/api/emojis": return "catalog_search";
    case "/api/emojis/:id": return "catalog_detail";
    case "/api/analyze": return "analyze";
    default: return "unmatched";
  }
}

export function createWorker(publicKeyHex: string) {
  const app = new Hono<{ Bindings: AnalysisBindings; Variables: RequestVariables }>();

  // Replace Hono's default error logger: exception messages can contain submitted text.
  app.onError((_error, c) => c.text("Internal Server Error", 500));
  app.use("*", async (c, next) => {
    const start = performance.now();
    try {
      await next();
    } catch {
      // Hono forwards non-Error throws without invoking its error handler.
      c.res = c.text("Internal Server Error", 500);
    }
    console.log({
      event: "worker_request",
      route: routeCategory(routePath(c, -1)),
      status: c.res.status,
      durationMs: Math.round(performance.now() - start),
      mode: c.get("mode") ?? null,
      source: c.get("source") ?? null,
      fallback: c.get("fallback") ?? "none",
    });
  });

  app.use("/api/emojis/*", async (c, next) => {
    const locale = c.req.query("locale") ?? "en";
    if (locale !== "en" && locale !== "ru") {
      return c.json({ error: "Unsupported locale" }, 400);
    }
    c.set("locale", locale);
    await next();
  });

  app.get("/api/emojis", (c) => {
    const items = searchEntries(c.req.query("q") ?? "", c.get("locale"));
    return c.json({ items });
  });

  app.get("/api/emojis/:id", (c) => {
    const entry = getEntry(c.req.param("id"), c.get("locale"));
    if (!entry) return c.json({ error: "Unknown emoji ID" }, 404);
    return c.json(entry);
  });

  app.post("/api/analyze",
    async c => {
      c.header("Cache-Control", "no-store");
      const bytes = await analysisBytes(c.req.raw);
      if (!bytes) return c.json({ error: "Message body is too large." }, 413);
      if (c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return c.json({ error: "Send application/json." }, 415);
      }
      let payload: unknown;
      try { payload = JSON.parse(new TextDecoder().decode(bytes)); }
      catch { return c.json({ error: "Invalid JSON." }, 400); }
      const input = readInput(payload);
      if (typeof input === "string") return c.json({ error: input }, 400);
      c.set("mode", input.mode);
      const identity = await visitorIdentity(c.req.raw, bytes, publicKeyHex);
      const result = await analyzeWithModel(input, localAnalysis(input), c.env, identity.clientKey,
        cause => c.set("fallback", cause));
      c.set("source", result.source);
      if (identity.kind === "verified" && input.mode === "checker") c.header("X-Emoji-Proxy-Verified", "v2");
      return c.json(result);
    },
  );
  return app;
}

export default createWorker(proxyPublicKeyHex);
