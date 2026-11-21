import { Hono } from "hono";
import { routePath } from "hono/route";
import { bodyLimit } from "hono/body-limit";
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
const app = new Hono<{ Bindings: AnalysisBindings; Variables: RequestVariables }>();

function routeCategory(template: string) {
  switch (template) {
    case "/api/emojis": return "catalog_search";
    case "/api/emojis/:id": return "catalog_detail";
    case "/api/analyze": return "analyze";
    default: return "unmatched";
  }
}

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
  bodyLimit({ maxSize: 16 * 1024, onError: c => c.json({ error: "Message body is too large." }, 413) }),
  async c => {
    c.header("Cache-Control", "no-store");
    if (c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return c.json({ error: "Send application/json." }, 415);
    }
    let payload: unknown;
    try { payload = await c.req.json(); }
    catch { return c.json({ error: "Invalid JSON." }, 400); }
    const input = readInput(payload);
    if (typeof input === "string") return c.json({ error: input }, 400);
    c.set("mode", input.mode);
    const result = await analyzeWithModel(input, localAnalysis(input), c.env, c.req.header("CF-Connecting-IP"),
      cause => c.set("fallback", cause));
    c.set("source", result.source);
    return c.json(result);
  },
);

export default app;
