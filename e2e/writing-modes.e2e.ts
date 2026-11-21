import { expect, test, type Page } from "@playwright/test";

type Mode = "checker" | "composer" | "tone";

interface Analysis {
  mode: Mode;
  source: string;
  original: string;
  occurrences: Array<{ original: string; start: number; end: number }>;
  readings: string[];
  variants: string[];
  overall?: { source: "rules"; reading: string; quote?: string };
  notice?: string;
}

const modes = {
  checker: { name: "Context Checker", action: "Check context" },
  composer: { name: "Composer", action: "Compose variants" },
  tone: { name: "Tone Simulator", action: "Simulate tone" },
};

const smile = "\u{1F642}";
const technologist = "\u{1F469}\u{1F3FD}\u200D\u{1F4BB}";

function messageBox(page: Page) {
  return page.getByRole("textbox", { name: "Message", exact: true });
}

function resultRegion(page: Page) {
  return page.getByRole("region", { name: "Analysis result" });
}

async function visitMode(page: Page, mode: Mode) {
  await page.goto("/");
  await page.getByRole("link", { name: modes[mode].name, exact: true }).click();
  await expect(messageBox(page)).toBeVisible();
}

async function submit(page: Page, mode: Mode) {
  const responsePromise = page.waitForResponse(response =>
    response.request().method() === "POST" && new URL(response.url()).pathname === "/api/analyze");
  await page.getByRole("button", { name: modes[mode].action, exact: true }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const data: Analysis = await response.json();
  expect(data.mode).toBe(mode);
  await expect(resultRegion(page)).toBeVisible();
  return data;
}

test("Checker preserves both grapheme ranges and clears the analysis on a subsequent text-only submission", async ({ page }) => {
  await visitMode(page, "checker");
  const draft = `Hold ${technologist} until 16:35, then send box 81 ${smile}.`;
  await messageBox(page).fill(draft);
  const first = await submit(page, "checker");

  expect(first.original).toBe(draft);
  expect(first.source).toBe("rules");
  expect(first.occurrences.map(hit => hit.original)).toEqual([technologist, smile]);
  for (const hit of first.occurrences) {
    expect(draft.slice(hit.start, hit.end)).toBe(hit.original);
  }
  const result = resultRegion(page);
  const original = result.getByRole("blockquote");
  await expect(original).toHaveText(draft);
  await expect(original.locator("mark")).toHaveText([technologist, smile]);
  await expect(result.getByText("Rule-based suggestions", { exact: true })).toBeVisible();
  expect(first.readings.length).toBeGreaterThan(0);
  await expect(result.getByText(first.readings[0], { exact: true })).toBeVisible();

  const plain = "Hold box 81 until 16:35.";
  await messageBox(page).fill(plain);
  const next = await submit(page, "checker");
  expect(next).toMatchObject({ original: plain, source: "none", occurrences: [], readings: [], variants: [] });
  await expect(result.getByText("No model call", { exact: true })).toBeVisible();
  await expect(result.getByText(first.readings[0], { exact: true })).toHaveCount(0);
  await expect(messageBox(page)).toHaveValue(plain);
});

test("Composer styles the visitor's own draft on a narrow screen and returns to the catalog", async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await visitMode(page, "composer");
  const draft = "Once Kim approves, take four folders to Room 19 by 14:08.";
  await messageBox(page).fill(draft);
  await page.getByRole("combobox", { name: "Style", exact: true }).selectOption({ label: "Professional" });
  await page.getByRole("combobox", { name: "Density", exact: true }).selectOption({ label: "Minimal" });
  const minimal = await submit(page, "composer");
  expect(minimal.source).toBe("rules");
  expect(minimal.variants.length).toBeGreaterThan(0);
  await expect(resultRegion(page).getByText("Rule-based suggestions", { exact: true })).toBeVisible();
  await expect(resultRegion(page).getByText(minimal.variants[0], { exact: true }).first()).toBeVisible();

  await page.getByRole("combobox", { name: "Style", exact: true }).selectOption({ label: "Playful" });
  const playfulMinimal = await submit(page, "composer");
  expect(playfulMinimal.variants).not.toEqual(minimal.variants);

  await page.getByRole("combobox", { name: "Density", exact: true }).selectOption({ label: "Expressive" });
  const expressive = await submit(page, "composer");
  expect(expressive.variants.length).toBeGreaterThan(0);
  expect(expressive.variants).not.toEqual(playfulMinimal.variants);
  for (const variant of [...minimal.variants, ...playfulMinimal.variants, ...expressive.variants]) {
    expect(variant).toContain(draft);
  }
  const index = expressive.variants.findIndex(text => !playfulMinimal.variants.includes(text));
  expect(index).toBeGreaterThanOrEqual(0);
  const variant = expressive.variants[index];
  await expect(resultRegion(page).getByText(variant, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: `Copy variant ${index + 1}`, exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(variant);
  await expect(messageBox(page)).toHaveValue(draft);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("link", { name: "Explorer", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search the catalog" }).fill("navigation");
  await page.getByRole("button", { name: "Open lighthouse", exact: true }).click();
  await expect(page.getByRole("article", { name: "Catalog entry" })).toContainText("U+1F6D9");
});

test("Tone Simulator changes its visible reading when the same conditional message has a different audience", async ({ page }) => {
  await visitMode(page, "tone");
  const draft = `I can share the 15:20 estimate after Friday's approval ${smile}.`;
  await messageBox(page).fill(draft);
  await page.getByRole("combobox", { name: "Audience", exact: true }).selectOption({ label: "Client" });
  const client = await submit(page, "tone");
  const result = resultRegion(page);
  expect(client).toMatchObject({ original: draft, source: "rules" });
  expect(client.readings.length).toBeGreaterThan(0);
  await expect(result.getByText(client.readings[0], { exact: true })).toBeVisible();

  await page.getByRole("combobox", { name: "Audience", exact: true }).selectOption({ label: "Friend" });
  const friend = await submit(page, "tone");
  expect(friend.original).toBe(draft);
  expect(client.overall?.source).toBe("rules");
  expect(friend.overall).toEqual(client.overall);
  const audience = result.getByRole("region", { name: "How a friend might read it" });
  await expect(audience.getByText("Rule-based suggestions", { exact: true })).toBeVisible();
  await expect(audience.getByRole("listitem")).toHaveText(friend.readings);
  const different = friend.readings.filter(reading => !client.readings.includes(reading));
  expect(different.length).toBeGreaterThan(0);
  await expect(result.getByText(different[0], { exact: true })).toBeVisible();
  await expect(messageBox(page)).toHaveValue(draft);
});

test("Tone distinguishes a continuing wait from a plain statement and handles inconclusive text", async ({ page }) => {
  await page.goto("/?mode=tone");
  const result = resultRegion(page);
  const overall = result.getByRole("region", { name: "Overall tone" });
  const original = result.getByRole("region", { name: "Original message" }).getByRole("blockquote");
  const readings: string[] = [];
  for (const draft of ["I'm waiting for a reply.", "I'm still waiting for a reply."]) {
    await messageBox(page).fill(draft);
    const data = await submit(page, "tone");
    expect(data).toMatchObject({ original: draft, occurrences: [], overall: { source: "rules" } });
    const { quote, reading } = data.overall!;
    expect(quote).toBeTruthy();
    expect(draft).toContain(quote);
    if (draft.includes("still")) expect(quote).toMatch(/still/i);
    await expect(original).toHaveText(draft);
    await expect(overall.locator("q")).toHaveText(quote!);
    await expect(overall.getByText(reading, { exact: true })).toHaveAttribute("lang", "en");
    await expect(overall.getByText("Local wording rules", { exact: true })).toBeVisible();
    readings.push(reading);
  }
  expect(readings[0]).not.toBe(readings[1]);
  await messageBox(page).fill("The archive box is under the stairs.");
  const ambiguous = await submit(page, "tone");
  expect(ambiguous.overall?.quote).toBeUndefined();
  expect(ambiguous.overall?.reading).toMatch(/context|conversation|unclear|alone|open/i);
  await expect(overall.locator("q")).toHaveCount(0);
  await expect(overall).toContainText(ambiguous.overall!.reading);
});

test("a failed HTTP request keeps the draft available and a manual retry reaches the local Worker", async ({ page }) => {
  await visitMode(page, "checker");
  const draft = `Ship only after payment at 08:41 ${smile}.`;
  await messageBox(page).fill(draft);
  await page.route("**/api/analyze", route =>
    route.fulfill({ status: 503, json: { error: "Analysis is unavailable." } }), { times: 1 });
  await page.getByRole("button", { name: modes.checker.action, exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(messageBox(page)).toHaveValue(draft);
  const responsePromise = page.waitForResponse(response => response.request().method() === "POST" &&
    new URL(response.url()).pathname === "/api/analyze" && response.status() === 200);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  const reply: Analysis = await (await responsePromise).json();
  expect(reply).toMatchObject({ original: draft, source: "rules" });
  await expect(resultRegion(page).getByText("Rule-based suggestions", { exact: true })).toBeVisible();
});
