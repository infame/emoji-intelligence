import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ hasTouch: true });
test.beforeEach(async ({ browserName, page }) => {
  if (browserName === "webkit") await page.setViewportSize({ width: 390, height: 844 });
});

async function activate(button: Locator) {
  if (button.page().context().browser()?.browserType().name() === "webkit") await button.tap();
  else await button.click();
}

const smile = "\u{1f642}";
const engineer = "\u{1f469}\u{1f3fd}\u200d\u{1f4bb}";
const draft = (page: Page) => page.getByRole("textbox", { name: "Message", exact: true });

test("inserts emoji at the selection and submits a lone emoji with Enter in all three tools", async ({ page }) => {
  for (const mode of ["checker", "tone", "composer"]) {
    await page.goto("/?mode=" + mode);
    const field = draft(page);
    await field.fill("to replace");
    await field.press("ControlOrMeta+a");
    await activate(page.getByRole("button", { name: "Add emoji" }));
    await activate(page.getByRole("button", { name: "Insert slightly smiling face" }));
    await expect(field).toHaveValue(smile);
    await expect(field).toBeFocused();
    await field.press("ControlOrMeta+z");
    await expect(field).toHaveValue("to replace");
    await field.press("ControlOrMeta+Shift+z");
    await expect(field).toHaveValue(smile);
    const response = page.waitForResponse(r => r.url().endsWith("/api/analyze") && r.request().method() === "POST");
    await field.press("Enter");
    expect(await (await response).json()).toMatchObject({ original: smile, source: "rules" });
    await expect(page.getByRole("region", { name: "Analysis result" })).toContainText("slightly smiling face");
  }
});

test("native copy/paste at a selection keeps multiple lines and whole emoji including over-limit drafts", async ({ page }) => {
  await page.goto("/?mode=checker");
  const field = draft(page);
  const requests: string[] = [];
  page.on("request", r => { if (r.url().endsWith("/api/analyze")) requests.push(r.postData()!); });
  await field.fill(engineer);
  await field.press("Shift+Enter");
  await field.press("End");
  await page.keyboard.insertText(smile);
  await expect(field).toHaveValue(engineer + "\n" + smile);
  await field.press("ControlOrMeta+a");
  await field.press("ControlOrMeta+c");
  await field.fill("Begin XX end");
  await field.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(6, 8));
  await field.press("ControlOrMeta+v");
  await expect(field).toHaveValue("Begin " + engineer + "\n" + smile + " end");
  await field.fill("a".repeat(997));
  await field.press("ControlOrMeta+v");
  await expect(field).toHaveValue("a".repeat(997) + engineer + "\n" + smile);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("button", { name: "Check context" })).toBeDisabled();
  await field.press("Enter");
  expect(requests).toEqual([]);
  await field.fill(smile);
  await field.press("Enter");
  await expect(page.getByRole("region", { name: "Analysis result" })).toBeVisible();
});

test("Paste replaces a selection, ignores stale clipboard reads, and supports a denied read", async ({ page }) => {
  await page.goto("/?mode=checker");
  const field = draft(page);
  await field.fill("AxxB");
  await field.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(1, 3));
  await page.evaluate(value => Object.defineProperty(navigator.clipboard, "readText", {
    configurable: true, value: async () => value,
  }), engineer);
  const paste = page.getByRole("button", { name: "Paste", exact: true });
  await activate(paste);
  await expect(field).toHaveValue("A" + engineer + "B");
  await expect(field).toBeFocused();
  await field.press("ControlOrMeta+z");
  await expect(field).toHaveValue("AxxB");
  await field.press("ControlOrMeta+Shift+z");
  await expect(field).toHaveValue("A" + engineer + "B");
  await page.keyboard.insertText("!");
  await expect(field).toHaveValue("A" + engineer + "!B");

  await page.evaluate(() => Object.defineProperty(navigator.clipboard, "readText", {
    configurable: true, value: () => new Promise(resolve => {
      document.addEventListener("clipboardReady", () => resolve("stale"), { once: true });
    }),
  }));
  await activate(paste);
  await field.fill("my new draft");
  await page.evaluate(() => { document.dispatchEvent(new Event("clipboardReady")); });
  await expect(field).toHaveValue("my new draft");
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, "readText", {
    configurable: true, value: async () => { throw new DOMException("denied", "NotAllowedError"); },
  }));
  await activate(paste);
  await expect(page.getByText(/device’s Paste command/)).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("my new draft");
});
