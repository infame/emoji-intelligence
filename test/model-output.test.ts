import { describe, expect, it } from "vitest";
import type { AnalysisInput } from "../src/analysis-input";
import { decodeModelContent } from "../src/model-output";

const input: AnalysisInput = { mode: "composer", text: "Order 2 folders for Room 18.", locale: "en",
  audience: "colleague", style: "professional", density: "minimal" };
const pin = "\u{1f4cc}", paper = "\u{1f4dd}", folder = "\u{1f4c2}";
const decode = (a: string, b: string, text = input.text) =>
  decodeModelContent({ ...input, text }, JSON.stringify({ variants: [a, b] }));

describe("the live model response contract", () => {
  it("accepts two distinct variants that preserve words, facts and density", () => {
    const a = input.text + " " + folder, b = pin + " " + input.text;
    expect(decode(a, b)?.variants).toEqual([a, b]);
    expect(decode(a, a)).toBeUndefined();
    expect(decode(a, b.replace("18", "8"))).toBeUndefined();
    expect(decode(a, b + paper)).toBeUndefined();
    expect(decode(a, b.replace("2 folders", "2folders"))).toBeUndefined();
  });

  it("preserves an existing pictogram in its original position", () => {
    const text = "Pack " + folder + " first.";
    expect(decode(text + pin, text + paper, text)).toBeDefined();
    const moved = "Pack first. " + folder + paper;
    expect(decode(text + pin, moved, text)).toBeUndefined();
  });

  it("accepts only the fields required for the chosen mode", () => {
    const reading = JSON.stringify({ readings: ["A peer might hear a request."] });
    expect(decodeModelContent({ ...input, mode: "tone" }, reading)?.readings).toHaveLength(1);
    expect(decodeModelContent({ ...input, mode: "checker" }, reading)).toBeUndefined();
    expect(decodeModelContent({ ...input, mode: "tone" }, JSON.stringify({ readings: ["x"], hidden: "" }))).toBeUndefined();
  });
});
