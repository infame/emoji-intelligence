import { exports } from "cloudflare:workers";
import { assert, describe, expect, it } from "vitest";

interface CatalogEntry {
  id: string;
  emoji: string;
  name: string;
  keywords: string[];
}

const origin = "https://catalog.test";
const lighthouse = {
  id: "1f6d9",
  emoji: "\u{1f6d9}",
  name: "lighthouse",
  keywords: ["beacon", "enlightenment", "guidance", "hope", "light", "maritime", "navigation", "sea", "signal"],
};

async function search(q: string, locale?: string) {
  const url = new URL("/api/emojis", origin);
  url.searchParams.set("q", q);
  if (locale) url.searchParams.set("locale", locale);
  const response = await exports.default.fetch(url.toString());
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/json");
  const body = await response.json() as { items: CatalogEntry[] };
  expect(Array.isArray(body.items)).toBe(true);
  return body.items;
}

async function openEntry(id: string, locale?: string) {
  const url = new URL(`/api/emojis/${encodeURIComponent(id)}`, origin);
  if (locale) url.searchParams.set("locale", locale);
  return exports.default.fetch(url.toString());
}

describe("Explorer catalog over HTTP", () => {
  it("finds lighthouse by keyword and opens the same entry using its result ID", async () => {
    const results = await search("beacon");
    const entry = results.find(item => item.id === lighthouse.id);
    assert.isDefined(entry, "Lighthouse missing from keyword search");
    expect(entry).toMatchObject(lighthouse);

    const detail = await openEntry(entry.id);
    expect(detail.status).toBe(200);
    expect(detail.headers.get("content-type")).toContain("application/json");
    expect(await detail.json()).toEqual(entry);
  });

  it("matches a short name that is absent from the entry's keywords", async () => {
    const entries = await search("lighthouse");
    expect(entries.find(item => item.id === lighthouse.id)).toMatchObject(lighthouse);
  });

  it("returns CLDR 49 names and keywords for the selected locale under one ID", async () => {
    const localized = {
      id: lighthouse.id,
      emoji: lighthouse.emoji,
      name: "\u043c\u0430\u044f\u043a",
      keywords: [
        "\u0431\u0430\u0448\u043d\u044f",
        "\u043c\u043e\u0440\u0435",
        "\u043d\u0430\u0432\u0438\u0433\u0430\u0446\u0438\u044f",
        "\u043d\u0430\u0434\u0435\u0436\u0434\u0430",
        "\u043e\u0440\u0438\u0435\u043d\u0442\u0438\u0440",
        "\u0441\u0432\u0435\u0442",
        "\u0441\u0438\u0433\u043d\u0430\u043b",
      ],
    };
    const results = await search(localized.keywords[2], "ru");
    expect(results.find(item => item.id === lighthouse.id)).toMatchObject(localized);
    for (const [locale, expected] of [["en", lighthouse], ["ru", localized]] as const) {
      const detail = await openEntry(lighthouse.id, locale);
      expect(detail.status).toBe(200);
      expect(await detail.json()).toMatchObject(expected);
    }
  });

  it("uses the fully qualified ID for both red heart spellings", async () => {
    const fullyQualified = "\u2764\ufe0f";
    for (const spelling of ["\u2764", fullyQualified]) {
      const entries = await search(spelling);
      expect(entries.map(entry => entry.id)).toEqual(["2764-fe0f"]);
      expect(entries[0].emoji).toBe(fullyQualified);
    }
  });

  it("finds whole emoji in pasted text, once per identity in reading order", async () => {
    const canada = "\u{1f1e8}\u{1f1e6}";
    const unlisted = "\u{1f600}\u200d\u{1f680}";
    const text = `Check ${canada}, \u2764, ${unlisted}, \u2764\ufe0f or ${canada}`;
    const entries = await search(text);
    expect(entries.map(entry => entry.id)).toEqual(["1f1e8-1f1e6", "2764-fe0f"]);
  });

  it("finds and opens a CLDR derived entry by its localized name", async () => {
    // Both short names come from annotationsDerived; each locale supplies a single keyword.
    const flag = { id: "1f1e8-1f1e6", emoji: "\u{1f1e8}\u{1f1e6}" };
    const locales = [
      ["en", "flag: Canada", "flag"],
      ["ru", "\u0444\u043b\u0430\u0433: \u041a\u0430\u043d\u0430\u0434\u0430", "\u0444\u043b\u0430\u0433"],
    ] as const;
    for (const [locale, name, keyword] of locales) {
      const expected = { ...flag, name, keywords: [keyword] };
      const entry = (await search(name, locale)).find(item => item.id === flag.id);
      assert.isDefined(entry, "Canada flag missing from name search");
      expect(entry).toMatchObject(expected);
      const detail = await openEntry(entry.id, locale);
      expect(detail.status).toBe(200);
      expect(await detail.json()).toEqual(entry);
    }
  });

  it("returns an empty list for a miss and 404 for an unknown sequence ID", async () => {
    expect(await search("no-catalog-match-xyzzy")).toEqual([]);
    expect((await openEntry("10ffff")).status).toBe(404);
  });

  it("rejects an unsupported locale on both routes", async () => {
    const list = await exports.default.fetch(`${origin}/api/emojis?q=beacon&locale=zz`);
    expect(list.status).toBe(400);
    expect((await openEntry(lighthouse.id, "zz")).status).toBe(400);
  });
});
