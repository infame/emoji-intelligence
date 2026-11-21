import { expect, test, type Page, type Response } from "@playwright/test";

const mount = "/emoji/";
const engineering = mount + "engineering/";
const sample = "Send the draft after approval \u{1F642}";

test.beforeAll(async ({ request }) => {
  // A loopback portfolio origin can still forward to the public Worker without the rehearsal preload.
  const proof = await request.get(mount + "api/emojis?q=__mount_rehearsal__", { maxRedirects: 0 });
  expect(proof.status(), "The local Worker rehearsal probe must succeed.").toBe(200);
  expect(proof.headers()["content-language"], "The portfolio must verify its local Worker upstream before browser requests.")
    .toBe("x-emoji-loopback");
});

function trackRequests(page: Page, origin: string) {
  const escaped: string[] = [];
  const responses: Response[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && (url.origin !== origin || !(url.pathname === "/emoji" || url.pathname.startsWith(mount)))) {
      escaped.push(url.origin + url.pathname);
    }
  });
  page.on("response", response => responses.push(response));
  return { escaped, responses };
}

function apiResponse(page: Page, path: string, method: string) {
  return page.waitForResponse(res => new URL(res.url()).pathname === mount + "api/" + path && res.request().method() === method);
}

function mountedURL(origin: string, path = mount, search = "") {
  return (url: URL) => url.origin === origin && url.pathname.replace(/\/$/, "") === path.replace(/\/$/, "") &&
    url.search === search;
}

test("the mounted Explorer survives refresh, loads its own assets and opens catalog records", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const network = trackRequests(page, origin);
  const html = await page.goto("/emoji");
  expect(html?.status()).toBe(200);
  expect(await html?.headerValue("content-type")).toMatch(/text\/html/i);
  await expect(page).toHaveURL(mountedURL(origin));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Emoji Explorer");
  await page.reload();
  const search = apiResponse(page, "emojis", "GET");
  await page.getByRole("button", { name: "Search for beacon" }).click();
  const found = await search;
  expect(found.status()).toBe(200);
  expect(new URL(found.url()).searchParams.get("q")).toBe("beacon");
  const entries: { id: string; name: string }[] = (await found.json()).items;
  expect(entries.map(e => e.name).sort()).toEqual(["lighthouse", "police car light"]);
  const record = entries.find(e => e.name === "lighthouse")!;
  const detail = apiResponse(page, "emojis/" + record.id, "GET");
  await page.getByRole("button", { name: "Open lighthouse", exact: true }).click();
  const response = await detail;
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual(record);
  await expect(page.getByRole("article", { name: "Catalog entry" })).toContainText("U+1F6D9");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const assets = network.responses.filter(r => new URL(r.url()).pathname.startsWith(mount + "assets/") && r.ok());
  for (const [type, contentType] of [
    ["stylesheet", /text\/css/i], ["script", /javascript/i], ["font", /font\/|application\/(?:font|octet-stream)/i],
  ] as const) {
    expect(assets.some(r => r.request().resourceType() === type && contentType.test(r.headers()["content-type"] ?? ""))).toBe(true);
  }
  expect(assets.some(r => /\/lighthouse-[^/]+\.ttf$/i.test(new URL(r.url()).pathname))).toBe(true);
  expect(network.escaped).toEqual([]);
});

test("all three writing tools navigate, refresh, and submit to the mounted API", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const network = trackRequests(page, origin);
  await page.goto("/emoji?mode=checker");
  await expect(page).toHaveURL(mountedURL(origin, mount, "?mode=checker"));
  for (const [mode, nav, heading, action] of [
    ["checker", "Context Checker", "Context Checker", "Check context"],
    ["composer", "Composer", "Emoji Composer", "Compose variants"],
    ["tone", "Tone Simulator", "Tone Simulator", "Simulate tone"],
  ] as const) {
    await page.getByRole("navigation", { name: "Tools" }).getByRole("link", { name: nav, exact: true }).click();
    await expect(page).toHaveURL(mountedURL(origin, mount, "?mode=" + mode));
    const html = await page.reload();
    expect(html?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole("textbox", { name: "Message", exact: true }).fill(sample);
    const posted = apiResponse(page, "analyze", "POST");
    await page.getByRole("button", { name: action, exact: true }).click();
    const response = await posted;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({ mode, text: sample });
    expect(await response.json()).toMatchObject({ mode, original: sample, source: "rules" });
    await expect(page.getByRole("region", { name: "Analysis result" })).toContainText(sample);
  }
  await page.getByRole("link", { name: "Explorer", exact: true }).click();
  await expect(page).toHaveURL(mountedURL(origin));
  expect(network.escaped).toEqual([]);
});

test("the engineering case, catalog evidence, and both return links stay on the mount", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const network = trackRequests(page, origin);
  await page.goto(mount);
  await page.getByRole("link", { name: "Engineering case study" }).click();
  await expect(page).toHaveURL(mountedURL(origin, engineering));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Why only Tone Simulator calls a model");
  const recordLink = page.getByRole("link", { name: /See the lighthouse record/ });
  const [res] = await Promise.all([apiResponse(page, "emojis/1f6d9", "GET"), recordLink.click()]);
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ id: "1f6d9", name: "lighthouse" });
  await page.goBack();
  await page.getByRole("link", { name: "Try Tone Simulator" }).click();
  await expect(page).toHaveURL(mountedURL(origin, mount, "?mode=tone"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tone Simulator");
  await page.goto("/emoji/engineering?visit=direct");
  await expect(page).toHaveURL(mountedURL(origin, engineering, "?visit=direct"));
  const homeLink = page.getByRole("link", { name: "Emoji Intelligence", exact: true });
  expect(mountedURL(origin)(new URL(await homeLink.evaluate((el: HTMLAnchorElement) => el.href)))).toBe(true);
  await page.getByRole("link", { name: "Explore the four tools" }).click();
  await expect(page).toHaveURL(mountedURL(origin));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Emoji Explorer");
  expect(network.escaped).toEqual([]);
});

test("the portfolio homepage, existing project and its image still use their original routes", async ({ page }) => {
  const home = await page.goto("/");
  expect(home?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Slava Anosov");
  const project = await page.goto("/projects/yajt");
  expect(project?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("YAJT");
  const panel = page.locator('img[src="/images/yajt/fit-overview.jpg"]');
  await panel.scrollIntoViewIfNeeded();
  await expect.poll(() => panel.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});
