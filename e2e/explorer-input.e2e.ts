import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("pasting a message finds its distinct emoji in order and copies a full sequence from either view", async ({ page }) => {
  const technologist = "\u{1f469}\u{1f3fd}\u200d\u{1f4bb}";
  const canada = "\u{1f1e8}\u{1f1e6}";
  const marker = "Team handoff";
  const message = `${marker} ${technologist}\n${canada} ${technologist}`;
  const queries: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/emojis") queries.push(url.searchParams.get("q") ?? "");
  });
  await page.goto("/?mode=checker");
  const editor = page.getByRole("textbox");
  await editor.fill(message);
  await editor.press("ControlOrMeta+a");
  await editor.press("ControlOrMeta+c");
  await page.getByRole("link", { name: "Explorer", exact: true }).tap();
  const search = page.getByRole("searchbox", { name: "Search the catalog" });
  await search.tap();
  await search.press("ControlOrMeta+v");
  await search.press("Enter");
  const rows = page.getByRole("button", { name: /^Open / });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAccessibleName("Open woman technologist: medium skin tone");
  await expect(rows.nth(1)).toHaveAccessibleName("Open flag: Canada");
  expect(queries.length).toBeGreaterThan(0);
  expect(queries.every(query => !query.includes(marker))).toBe(true);

  // Pasting the copied value detects lost modifiers, selectors or joiners.
  await page.getByRole("button", { name: "Copy woman technologist: medium skin tone emoji" }).tap();
  await search.tap();
  await search.press("ControlOrMeta+a");
  await search.press("Backspace");
  await search.press("ControlOrMeta+v");
  await expect(search).toHaveValue(technologist);
  await expect(rows).toHaveCount(1);

  await search.fill(canada);
  await page.getByRole("button", { name: "Open flag: Canada" }).press("Enter");
  const card = page.getByRole("article", { name: "Catalog entry" });
  await card.getByRole("button", { name: "Copy flag: Canada emoji" }).press("Enter");
  await search.tap();
  await search.press("ControlOrMeta+a");
  await search.press("Backspace");
  await search.press("ControlOrMeta+v");
  await expect(search).toHaveValue(canada);
});

test("pasted words and unlisted sequences never enter search URLs, even after editing or submitting", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/emojis") requests.push(url.search);
  });
  const search = page.getByRole("searchbox", { name: "Search the catalog" });
  await page.goto("/");
  const messages = ["Private handoff notes", "Private \u{1f600}\u200d\u{1f680} update", "police car light"];
  for (const message of messages) {
    await page.getByRole("link", { name: "Context Checker", exact: true }).tap();
    const editor = page.getByRole("textbox", { name: "Message" });
    await editor.fill(message);
    await editor.press("ControlOrMeta+a");
    await editor.press("ControlOrMeta+c");
    await page.getByRole("link", { name: "Explorer", exact: true }).tap();
    await search.tap();
    await search.press("ControlOrMeta+v");
    await expect(search).toHaveValue(message);
    await search.press("Enter");
    if (message === "police car light") {
      await expect(page.getByRole("button", { name: "Open police car light", exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole("heading", { name: "No matches found" })).toBeVisible();
    }
    // A normal edit after paste must retain the same privacy handling.
    await search.fill("upside-down face");
    await search.press("Enter");
    await expect(page.getByRole("button", { name: "Open upside-down face", exact: true })).toBeVisible();
  }
  expect(requests).toEqual(["?locale=en"]);
  await page.getByRole("button", { name: "Clear search" }).tap();
  await search.fill("compass");
  await search.press("Enter");
  await expect(page.getByRole("button", { name: "Open compass", exact: true })).toBeVisible();
  expect(requests).toContain("?q=compass");
});
