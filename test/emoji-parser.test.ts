import { describe, expect, it } from "vitest";
import { parseEmoji } from "../src/emoji-parser.ts";

function occurrence(original: string, start: number, end: number, canonical = original) {
  return { original, canonical, start, end };
}

describe("parseEmoji", () => {
  it.each([
    {
      name: "finds the final emoji after a text prefix",
      text: "Another Friday release 🙂",
      expected: [occurrence("🙂", 23, 25)],
    },
    {
      name: "keeps a skin tone and ZWJ in one match and counts their UTF-16 units",
      text: "Thanks 👩🏽‍💻 for the fix 🙂",
      expected: [occurrence("👩🏽‍💻", 7, 14), occurrence("🙂", 27, 29)],
    },
    {
      name: "returns both adjacent occurrences of the same emoji",
      text: "🙂🙂",
      expected: [occurrence("🙂", 0, 2), occurrence("🙂", 2, 4)],
    },
    {
      name: "returns an empty list for plain text",
      text: "Thanks for the fix",
      expected: [],
    },
    {
      name: "skips a standalone skin tone component",
      text: "🏽",
      expected: [],
    },
    {
      name: "uses one canonical red heart for both spellings and retains each original span",
      text: "❤ ❤️",
      expected: [occurrence("❤", 0, 1, "❤️"), occurrence("❤️", 2, 4)],
    },
    {
      name: "recognizes the Emoji 18.0 lighthouse without editorial data",
      text: "🛙",
      expected: [occurrence("🛙", 0, 2)],
    },
    {
      name: "skips the entire unknown ZWJ cluster and continues at the next grapheme",
      text: "🙂‍🚀🙂",
      expected: [occurrence("🙂", 5, 7)],
    },
    {
      name: "canonicalizes minimally qualified face in clouds without extending its source range",
      text: "😶‍🌫",
      expected: [occurrence("😶‍🌫", 0, 5, "😶‍🌫️")],
    },
  ])("$name", ({ text, expected }) => {
    const matches = parseEmoji(text);
    expect(matches).toStrictEqual(expected);
    for (const { original, start, end } of matches) {
      expect(text.slice(start, end)).toBe(original);
    }
  });
});
