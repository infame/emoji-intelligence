import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { readInput } from "./analysis-input";
import { localAnalysis } from "./analysis-rules";
import { analyzeWithModel, type AnalysisBindings } from "./model-adapter";
export { AnalysisBudget } from "./analysis-budget";
import { getEntry, searchEntries, type CatalogLocale } from "./catalog";

const app = new Hono<{ Bindings: AnalysisBindings; Variables: { locale: CatalogLocale } }>();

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
    const result = await analyzeWithModel(input, localAnalysis(input), c.env, c.req.header("CF-Connecting-IP"));
    return c.json(result);
  },
);

export default app;
