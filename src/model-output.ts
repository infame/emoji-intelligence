import type { AnalysisInput } from "./analysis-input";
import { parseEmoji } from "./emoji-parser.ts";

export interface ModelSuggestions { readings: string[]; variants: string[] }

function texts(value: unknown, min: number, max: number): value is string[] {
  return Array.isArray(value) && value.length >= min && value.length <= max &&
    value.every(item => typeof item === "string" && item.trim() && item.length <= 1600);
}

function composedParts(text: string) {
  const glyphs = parseEmoji(text);
  let words = "", start = 0, position = 0;
  const anchored = [];
  for (const glyph of glyphs) {
    const chunk = text.slice(start, glyph.start);
    words += chunk;
    position += chunk.replace(/\s/gu, "").length;
    anchored.push({ spelling: glyph.original, position });
    start = glyph.end;
  }
  return { words: (words + text.slice(start)).trim().replace(/\s+/gu, " "), glyphs: anchored };
}

export function decodeModelContent(input: AnalysisInput, content: unknown): ModelSuggestions | undefined {
  if (typeof content !== "string" || content.length > 8000) return;
  let value: unknown;
  try { value = JSON.parse(content); } catch { return; }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return;
  const fields = Object.keys(value);
  const data = value as Record<string, unknown>;
  if (input.mode === "checker" && fields.length === 2 && texts(data.readings, 1, 3) &&
      typeof data.rewrite === "string" && data.rewrite.trim() && data.rewrite.length <= 1600) {
    return { readings: data.readings, variants: [data.rewrite] };
  }
  if (fields.length !== 1) return;
  if (input.mode === "tone" && texts(data.readings, 1, 2)) return { readings: data.readings, variants: [] };
  if (input.mode !== "composer" || !texts(data.variants, 2, 2) || data.variants[0] === data.variants[1]) return;
  const original = composedParts(input.text);
  const added = { minimal: 1, moderate: 2, expressive: 3 }[input.density];
  for (const variant of data.variants) {
    const parts = composedParts(variant);
    if (parts.words !== original.words || parts.glyphs.length !== original.glyphs.length + added) return;
    let found = 0;
    for (const glyph of parts.glyphs) {
      const expected = original.glyphs[found];
      if (glyph.spelling === expected?.spelling && glyph.position === expected.position) found++;
    }
    if (found !== original.glyphs.length) return;
  }
  return { readings: [], variants: data.variants };
}
