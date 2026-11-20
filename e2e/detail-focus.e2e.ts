import { expect, test, type Page } from "@playwright/test";

const lighthouse = "**/api/emojis/1f6d9";

async function holdFirstDetail(page: Page, status: 200 | 503) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(lighthouse, async route => {
    expect(route.request().method()).toBe("GET");
    const upstream = await route.fetch();
    expect(upstream.status()).toBe(200);
    await gate;
    if (status === 200) {
      await route.fulfill({ response: upstream });
    } else {
      await route.fulfill({ status, json: { error: "Temporarily unavailable" } });
    }
  }, { times: 1 });
  return release;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search for beacon" }).click();
});

test("keyboard opening moves focus to the panel while the detail request is pending", async ({ page }) => {
  const release = await holdFirstDetail(page, 200);
  try {
    await page.getByRole("button", { name: "Open lighthouse", exact: true }).press("Enter");
    await expect(page.getByRole("status")).toContainText("Opening entry");
    await expect(page.locator(".detail-panel")).toBeFocused();
  } finally {
    release();
  }
  await expect(page.getByRole("heading", { name: "lighthouse", exact: true })).toBeVisible();
});

for (const status of [200, 503] as const) {
  test(`detail HTTP ${status} preserves a return to search and the next typed character`, async ({ page }) => {
    const release = await holdFirstDetail(page, status);
    const search = page.getByRole("searchbox", { name: "Search the catalog" });
    try {
      await page.getByRole("button", { name: "Open lighthouse", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("Opening entry");
      await search.click();
      await expect(search).toBeFocused();
      await page.keyboard.press("End");
    } finally {
      release();
    }

    if (status === 200) {
      await expect(page.getByRole("heading", { name: "lighthouse", exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole("alert")).toContainText("This entry could not be loaded");
    }
    const focusedAfterResponse = await search.evaluate(element => document.activeElement === element);
    // A page-level key goes to the current focus. A locator-level key would refocus the search.
    await page.keyboard.press("x");
    expect.soft(focusedAfterResponse).toBe(true);
    expect(await search.inputValue()).toBe("beaconx");
  });
}

test("keyboard retry opens the real entry and Back restores the original result", async ({ page }) => {
  const release = await holdFirstDetail(page, 503);
  release();
  const result = page.getByRole("button", { name: "Open lighthouse", exact: true });
  await result.press("Enter");
  const retry = page.getByRole("alert").getByRole("button", { name: "Try again" });
  await retry.press("Enter");
  await expect(page.getByRole("heading", { name: "lighthouse", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open compass" }).press("Enter");
  await expect(page.getByRole("heading", { name: "compass", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to results" }).press("Enter");
  await expect(result).toBeFocused();
});
