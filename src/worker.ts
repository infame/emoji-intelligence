import { Hono } from "hono";
import { getEntry, searchEntries, type CatalogLocale } from "./catalog";

const app = new Hono<{ Variables: { locale: CatalogLocale } }>();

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

export default app;
