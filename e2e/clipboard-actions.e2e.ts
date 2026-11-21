import { expect, test, type Locator } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

async function tap(button: Locator) {
  await button.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await button.tap();
}

test("inserts an emoji at the selection and returns the caret to the draft", async ({ page }) => {
  await page.goto("/?mode=checker");
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  await message.fill("Before replace after");
  await message.evaluate((element: HTMLTextAreaElement) => {
    element.focus();
    element.setSelectionRange(7, 14);
  });
  const add = page.getByRole("button", { name: "Add emoji" });
  await tap(add);
  await page.getByRole("searchbox", { name: "Find an emoji" }).fill("lighthouse");
  await tap(page.getByRole("button", { name: "Insert lighthouse", exact: true }));
  await expect(message).toBeFocused();
  const symbol = "\u{1f6d9}";
  await expect(message).toHaveValue(`Before ${symbol} after`);
  await message.press("!");
  await expect(message).toHaveValue(`Before ${symbol}! after`);
  await tap(add);
  const search = page.getByRole("searchbox", { name: "Find an emoji" });
  await search.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("clipboard denial leaves the complete requested text selected for copying", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => { throw new DOMException("Denied", "NotAllowedError"); } },
    });
    document.execCommand = () => false;
  });
  await page.goto("/?mode=checker");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Okay \u{1F642}");
  await tap(page.getByRole("button", { name: "Check context" }));
  await tap(page.getByRole("button", { name: "Copy variant 1" }));
  const manual = page.getByLabel("Use your device’s Copy command.");
  await expect(manual).toHaveValue("Okay");
  await expect(manual).toBeFocused();
  expect(await manual.evaluate((element: HTMLTextAreaElement) =>
    element.value.slice(element.selectionStart, element.selectionEnd))).toBe("Okay");
});

test("a delayed clipboard rejection does not copy after the user leaves the result", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: () => new Promise((_resolve, reject) => {
        window.addEventListener("deny-copy", () => reject(new Error("Denied")), { once: true });
      }),
    } });
    document.execCommand = () => {
      document.documentElement.dataset.staleCopy = "yes";
      return false;
    };
  });
  await page.goto("/?mode=checker");
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  await message.fill("Okay \u{1f642}");
  await message.press("Enter");
  await tap(page.getByRole("button", { name: "Copy variant 1" }));
  await tap(page.getByRole("link", { name: "Composer", exact: true }));
  await message.fill("New draft");
  await page.evaluate(() => { window.dispatchEvent(new Event("deny-copy")); });
  await expect(message).toBeFocused();
  await expect(message).toHaveValue("New draft");
  expect(await page.locator("html").getAttribute("data-stale-copy")).toBeNull();
});
