import { expect, test, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";

const lighthouse = String.fromCodePoint(0x1f6d9);

function lighthouseInk(painted: Buffer, background: Buffer) {
  const image = PNG.sync.read(painted);
  const blank = PNG.sync.read(background);
  expect([image.width, image.height]).toEqual([blank.width, blank.height]);

  let red = 0, redX = 0, redY = 0;
  let gold = 0, goldX = 0, goldY = 0;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const [r, g, b] = image.data.subarray(offset, offset + 3);
    const difference = Math.max(
      Math.abs(r - blank.data[offset]),
      Math.abs(g - blank.data[offset + 1]),
      Math.abs(b - blank.data[offset + 2]),
    );
    if (difference < 12) continue;

    const x = (offset / 4) % image.width;
    const y = Math.floor(offset / 4 / image.width);
    if (r > 140 && r - g > 80 && r - b > 75) {
      red++;
      redX += x;
      redY += y;
    }
    if (r > 170 && g > 140 && g - b > 30 && r - g < 60) {
      gold++;
      goldX += x;
      goldY += y;
    }
  }
  // The Noto lighthouse has a red tower and a gold beam shining to its upper right.
  // Thresholds apply even at the smallest (inline) size, without requiring identical antialiasing.
  const matches = red >= 12 && gold >= 12 && goldX / gold > redX / red + 2 && redY / red > goldY / gold + 4;
  return { red, gold, matches };
}

async function checkPaint(element: Locator, label: string, testTofu = false) {
  await element.scrollIntoViewIfNeeded();
  await element.evaluate(() => document.fonts.ready.then(() => undefined));
  const screenshot = () => element.screenshot({ animations: "disabled", scale: "css" });
  const original = await screenshot();
  const bounds = await element.boundingBox();

  // Hide only the target substring. Keep the actual page artwork, text, box and border as controls.
  await element.evaluate((host, glyph) => {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const start = node.data.indexOf(glyph);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + glyph.length);
      const wrapper = document.createElement("span");
      wrapper.setAttribute("data-paint-control", "");
      wrapper.style.visibility = "hidden";
      range.surroundContents(wrapper);
      return;
    }
    throw new Error("Missing U+1F6D9 text");
  }, lighthouse);

  const wrapper = element.locator("[data-paint-control]");
  try {
    const background = await screenshot();
    expect(await element.boundingBox(), label).toEqual(bounds);
    const ink = lighthouseInk(original, background);
    expect(ink, label).toMatchObject({ matches: true });

    if (testTofu) {
      // A painted monochrome square has ink but must fail the same classifier.
      await wrapper.evaluate(span => {
        span.style.cssText = "visibility:visible;font-family:monospace;color:black";
        span.textContent = "\u25a1";
      });
      const tofu = await screenshot();
      expect(tofu.equals(background)).toBe(false);
      expect(lighthouseInk(tofu, background)).toMatchObject({ matches: false });
    }
  } finally {
    await wrapper.evaluate((span, glyph) => {
      const parent = span.parentNode!;
      span.replaceWith(glyph);
      parent.normalize();
    }, lighthouse);
  }
}

async function checkCopy(page: Page, quote: Locator) {
  const original = await quote.innerText();
  expect([...original].filter(character => character === lighthouse)).toHaveLength(1);
  await quote.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  expect(await page.evaluate(() => getSelection()?.toString())).toBe(original);
  await page.keyboard.press("ControlOrMeta+c");
  const search = page.getByRole("searchbox", { name: "Search the catalog" });
  await search.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(search).toHaveValue(original);
}

test("lighthouse paints a red tower and gold beam at every size and copies as Unicode text", async ({ page }) => {
  await page.goto("/");
  const starter = page.getByRole("button", { name: "Search for beacon" });
  await checkPaint(starter.locator(".specimen-glyph"), "starter");
  await starter.click();
  const result = page.getByRole("button", { name: "Open lighthouse", exact: true });
  await checkPaint(result.locator(".result-glyph"), "search result");
  await result.click();
  const entry = page.getByRole("article", { name: "Catalog entry" });
  await checkPaint(entry.locator(".entry-glyph"), "catalog entry", true);
  const quote = entry.getByRole("blockquote");
  await checkPaint(quote, "editorial example");
  await checkCopy(page, quote);
});
