import { expect, test, type Page, type Response } from "@playwright/test";

type Entry = { id: string; emoji: string; name: string; keywords: string[] };

function searchbox(page: Page) {
  return page.getByRole("searchbox", { name: "Search the catalog" });
}

function searchResponse(response: Response, query: string) {
  const url = new URL(response.url());
  return response.request().method() === "GET" && url.pathname === "/api/emojis" && url.searchParams.get("q") === query;
}

async function search(page: Page, query: string) {
  const response = page.waitForResponse(response => searchResponse(response, query));
  await searchbox(page).fill(query);
  await searchbox(page).press("Enter");
  const result = await response;
  expect(result.status()).toBe(200);
  return (await result.json() as { items: Entry[] }).items;
}

async function openResult(page: Page, entry: Entry, activation: "click" | "keyboard" = "click") {
  const detailResponse = page.waitForResponse(response =>
    response.request().method() === "GET" && new URL(response.url()).pathname === `/api/emojis/${entry.id}`);
  const results = page.getByRole("region", { name: "Search results" });
  const button = results.getByRole("button", { name: `Open ${entry.name}`, exact: true });
  if (activation === "keyboard") {
    await searchbox(page).focus();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      if (await button.evaluate(element => element === document.activeElement)) break;
    }
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
  } else {
    await button.click();
  }
  const detail = await detailResponse;
  expect(detail.status()).toBe(200);
  expect(await detail.json()).toEqual(entry);

  const article = page.getByRole("article", { name: "Catalog entry" });
  await expect(article.getByRole("heading", { name: entry.name, exact: true })).toBeVisible();
  await expect(article).toContainText(entry.emoji);
  await expect(article.getByRole("heading", { name: "Keywords", exact: true })).toBeVisible();
  await expect(article.getByText("CLDR 49", { exact: true })).toBeVisible();
  await expect(article.getByRole("listitem")).toHaveText(entry.keywords);
  return article;
}

test("initial, cleared and whitespace-only searches never request the complete catalog", async ({ page }) => {
  const blankRequests: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/emojis" && !url.searchParams.get("q")?.trim()) blankRequests.push(url.pathname);
  });
  await page.clock.install();
  await page.goto("/");
  const box = searchbox(page);
  await expect(box).toHaveValue("");
  await expect(page.getByRole("button", { name: "Search for beacon" })).toBeVisible();
  // Run past the search debounce, including when clearing does not cause navigation.
  await page.clock.runFor(1000);
  await search(page, "beacon");
  const lighthouse = page.getByRole("button", { name: "Open lighthouse", exact: true });
  await expect(lighthouse).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(box).toHaveValue("");
  await expect(lighthouse).toHaveCount(0);
  await page.clock.runFor(1000);
  await box.fill("   ");
  await box.press("Enter");
  await page.clock.runFor(1000);
  await expect(lighthouse).toHaveCount(0);
  await search(page, "compass");
  await expect(page.getByRole("button", { name: "Open compass", exact: true })).toBeVisible();
  expect(blankRequests).toEqual([]);
});

test("beacon shows both real matches and opens lighthouse by its returned ID", async ({ page, baseURL }) => {
  const allowedOrigin = new URL(baseURL!).origin;
  const externalRequests: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== allowedOrigin) externalRequests.push(url.origin);
  });
  await page.goto("/");
  const entries = await search(page, "beacon");
  expect(entries.map(entry => entry.name).sort()).toEqual(["lighthouse", "police car light"]);
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("button", { name: /^Open / })).toHaveCount(2);
  await expect(results.getByRole("button", { name: "Open police car light", exact: true })).toBeVisible();
  const lighthouse = entries.find(entry => entry.name === "lighthouse")!;
  expect(lighthouse.id).toBe("1f6d9");
  expect(lighthouse.keywords).toContain("maritime");
  const article = await openResult(page, lighthouse, "keyboard");
  const notes = article.getByRole("region", { name: "Usage notes" });
  await expect(notes.getByText("Editorial", { exact: true })).toBeVisible();
  await expect(notes.getByText(/synthetic/i)).toBeVisible();
  await expect(notes.getByRole("blockquote")).toContainText(lighthouse.emoji);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(externalRequests).toEqual([]);
});

test("a symbol search opens upside-down face with a possible reading, synthetic example and related emoji", async ({ page }) => {
  await page.goto("/");
  const entries = await search(page, "\u{1f643}");
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ id: "1f643", name: "upside-down face", keywords: ["face", "hehe", "smile", "upside-down"] });
  const article = await openResult(page, entries[0]);
  const notes = article.getByRole("region", { name: "Usage notes" });
  await expect(notes).toBeVisible();
  await expect(notes).toContainText(/\b(may|can|could|sometimes)\b/i);
  await expect(notes.getByText(/synthetic/i)).toBeVisible();
  await expect(notes.getByRole("blockquote")).toContainText(entries[0].emoji);
  await expect(notes.getByText("Related emoji", { exact: true })).toBeVisible();
  const firstRelated = notes.getByRole("button", { name: /^Open / }).first();
  const response = page.waitForResponse(response =>
    response.request().method() === "GET" && new URL(response.url()).pathname.startsWith("/api/emojis/"));
  await firstRelated.click();
  const relatedDetail = await response;
  expect(relatedDetail.status()).toBe(200);
  const related = await relatedDetail.json() as Entry;
  expect(related.id).not.toBe(entries[0].id);
  await expect(article.getByRole("heading", { name: related.name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to results" }).press("Enter");
  await expect(page.getByRole("button", { name: "Open upside-down face", exact: true })).toBeFocused();
});

test("a catalog-only record opens with its public fields and no editorial reading", async ({ page }) => {
  await page.goto("/");
  const entries = await search(page, "compass");
  const compass = entries.find(entry => entry.id === "1f9ed");
  expect(compass).toMatchObject({
    name: "compass",
    keywords: ["compass", "direction", "magnetic", "navigation", "orienteering"],
  });
  const article = await openResult(page, compass!);
  await expect(article.getByRole("region", { name: "Usage notes" })).toHaveCount(0);
});

test("an unmatched search replaces previous results with a visible empty state", async ({ page }) => {
  await page.goto("/");
  await search(page, "beacon");
  await expect(page.getByRole("button", { name: "Open lighthouse", exact: true })).toBeVisible();
  expect(await search(page, "no-catalog-match-xyzzy")).toEqual([]);
  await expect(page.getByRole("heading", { name: "No matches found" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(0);
});

test("keyboard users can continue from the first newly revealed search result", async ({ page }) => {
  await page.goto("/");
  const entries = await search(page, "face");
  const results = page.getByRole("region", { name: "Search results" });
  const more = results.getByRole("button", { name: "Show more results" });
  await expect(more).toBeVisible();
  const rows = results.getByRole("button", { name: /^Open / });
  const visible = await rows.count();
  const nextEntry = entries[visible];
  await more.focus();
  await page.keyboard.press("Enter");
  const nextButton = results.getByRole("button", { name: `Open ${nextEntry.name}`, exact: true });
  await expect(nextButton).toBeFocused();
  const expanded = await rows.count();
  expect(expanded).toBeGreaterThan(visible);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article").getByRole("heading", { name: nextEntry.name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to results" }).click();
  await expect(nextButton).toBeFocused();
  await expect(rows).toHaveCount(expanded);

  const newEntries = await search(page, "hand");
  expect(newEntries.length).toBeGreaterThan(visible);
  await expect(rows).toHaveCount(visible);
});
