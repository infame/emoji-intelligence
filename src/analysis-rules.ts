import copy from "./data/analysis-copy.json" with { type: "json" };
import vocabulary from "./data/analysis-vocabulary.json" with { type: "json" };
import type { AnalysisInput } from "./analysis-input";
import { getEntry } from "./catalog";
import { isEmojiReaction } from "./emoji-reaction";
import { overallTone, type OverallTone } from "./overall-tone";
import { parseEmoji, type EmojiOccurrence } from "./emoji-parser";

export interface AnalysisResult {
  mode: AnalysisInput["mode"];
  original: string;
  occurrences: EmojiOccurrence[];
  source: "rules" | "model" | "none";
  readings: string[];
  variants: string[];
  notice?: string;
  overall?: OverallTone;
}

export function notice(locale: AnalysisInput["locale"], reason: "rate" | "budget" | "unavailable") {
  return copy[locale][reason];
}

const smiles = new Set(["\u{1f642}", "\u{1f60a}", "\u{1f600}", "\u{1f603}", "\u{1f604}"]);
const upside = "\u{1f643}";
const smileCue = (match: EmojiOccurrence) => smiles.has(match.canonical) || match.canonical === upside;
const quote = (s: string) => `“${s}”`;

function words(english: string, translations: string[], atStart = false) {
  const start = atStart ? "^\\s*" : "(?<![\\p{L}\\p{N}])";
  const terms = [english, ...translations].join("|");
  return new RegExp(start + "(?:" + terms + ")(?![\\p{L}\\p{N}])", "iu");
}

const wordingSignals = [
  ["conditional", words("only if|unless|until|after|before|if", vocabulary.conditional)],
  ["repeat", words("another|yet again|again", vocabulary.repeat)],
  ["thanks", words("thanks|thank you|appreciate", vocabulary.thanks)],
  ["short", words("ok(?:ay)?|fine|sure|noted", vocabulary.short, true)],
  ["deadline", words("[0-2]?\\d:[0-5]\\d|(?:mon|tues|wednes|thurs|fri|satur|sun)day", vocabulary.deadline)],
  ["question", /\?/u],
  ["excited", /!/u],
] as const;

const compact = (text: string) => {
  const words = text.match(/\S+/gu) ?? [];
  const excerpt = words.slice(0, 9).join(" ");
  return excerpt.length > 90 || words.length > 9 ? Array.from(excerpt).slice(0, 90).join("") + "…" : excerpt;
};

function wording(input: AnalysisInput) {
  const phrases = copy[input.locale];
  for (const [key, pattern] of wordingSignals) {
    const match = pattern.exec(input.text);
    if (match) {
      let cue = match[0].trim();
      if (key === "conditional") {
        const phrase = input.text.slice(match.index).match(/^[^.!?\n,;]+/u)?.[0];
        cue = compact(phrase ?? cue);
      } else if (key === "question" || key === "excited") {
        cue = compact(input.text.slice(Math.max(0, match.index - 60), match.index + 1));
      }
      return { cue, reading: phrases[key].replace("{cue}", () => quote(cue)) };
    }
  }
  const cue = compact(input.text);
  return { cue, reading: phrases.neutral.replace("{cue}", () => quote(cue)) };
}

function symbolLabel(glyph: EmojiOccurrence, locale: AnalysisInput["locale"]) {
  const id = Array.from(glyph.canonical, c => c.codePointAt(0)!.toString(16)).join("-");
  const name = getEntry(id, locale)?.name;
  return name ? `${glyph.original} (${name})` : glyph.original;
}

function reactionMeaning(glyphs: string[]) {
  if (glyphs.length > 1) return "emojiMix";
  const glyph = glyphs[0];
  if (smiles.has(glyph)) return "emojiSmile";
  if (glyph === upside) return "emojiUpside";
  if (["\u{1F602}", "\u{1F923}"].includes(glyph)) return "emojiLaugh";
  if (["\u2764\uFE0F", "\u{1F49B}", "\u{1F499}", "\u{1FA77}"].includes(glyph)) return "emojiHeart";
  if (glyph.startsWith("\u{1F44D}")) return "emojiThumb";
  return "emojiAlone";
}

function reactionAnalysis(input: AnalysisInput, result: AnalysisResult): AnalysisResult {
  const phrases = copy[input.locale];
  const unique = new Map(result.occurrences.map(occurrence => [occurrence.canonical, occurrence]));
  const names = [...unique.values()].slice(0, 6).map(glyph => symbolLabel(glyph, input.locale));
  if (unique.size > names.length) names.push("…");
  const labels = phrases.emojiLabels.replace("{symbols}", () => names.join(", "));
  const meaning = phrases[reactionMeaning([...unique.keys()])];
  if (input.mode === "tone") {
    return { ...result, readings: [labels], overall: { source: "rules", reading: meaning } };
  }
  return { ...result, readings: [labels, input.mode === "composer" ? phrases.emojiComposer : meaning] };
}

function symbolReading(input: AnalysisInput, occurrences: EmojiOccurrence[]) {
  const phrases = copy[input.locale];
  const expressive = occurrences.find(smileCue);
  if (expressive) {
    const phrase = expressive.canonical === upside ? phrases.upside : phrases.smile;
    return phrase.replace("{cue}", () => quote(compact(input.text)));
  }
  const glyph = occurrences[0];
  if (!glyph) return undefined;
  return phrases.symbols.replace("{symbols}", () => symbolLabel(glyph, input.locale));
}

function neutralVariants(text: string, occurrences: EmojiOccurrence[]) {
  let end = text.length;
  for (let i = occurrences.length - 1; i >= 0; i--) {
    const glyph = occurrences[i];
    if (!smileCue(glyph) || text.slice(glyph.end, end).trim()) break;
    end = glyph.start;
  }
  if (end === text.length) return [text];
  const wording = text.slice(0, end).trimEnd();
  // In a request like "reply with", the trailing face is the content to send.
  if (/\b(?:with|using|send|type|insert|include)(?:\s+(?:only|just))?\s*:?$/iu.test(wording)) return [];
  return [wording || text];
}

const palettes = {
  professional: ["\u{1f4cc}", "\u{1f4dd}", "\u{1f4ce}"],
  casual: ["\u{1f4ac}", "\u{1f642}", "\u{1f44b}"],
  friendly: ["\u{1f60a}", "\u{1f49b}", "\u{1f31f}"],
  playful: ["\u{2728}", "\u{1f3a8}", "\u{1f308}"],
};
const topics: [RegExp, string][] = [
  [words("(?:folder|file|draft|document|note|report)s?", vocabulary.folders), "\u{1f4c2}"],
  [words("meeting|calendar|deadline|appointment|schedule|friday|tomorrow", vocabulary.calendar), "\u{1f4c5}"],
  [words("train|bus|ride|station", vocabulary.travel), "\u{1f689}"],
  [words("lunch|dinner|meal|restaurant", vocabulary.food), "\u{1f37d}\ufe0f"],
  [words("thanks|thank you|appreciate", vocabulary.thanks), "\u{1f64f}"],
  [words("idea|suggestion|brainstorm", vocabulary.idea), "\u{1f4a1}"],
  [words("call|phone", vocabulary.call), "\u{1f4de}"],
];

function compose(input: AnalysisInput) {
  const palette = palettes[input.style];
  const subject = topics.find(([pattern]) => pattern.test(input.text))?.[1];
  const count = { minimal: 1, moderate: 2, expressive: 3 }[input.density];
  const choices = [palette, subject ? [subject, palette[0], palette[1]] : [palette[1], palette[2], palette[0]]];
  return choices.map(icons => input.text + " " + icons.slice(0, count).join(" "));
}

export function localAnalysis(input: AnalysisInput): AnalysisResult {
  const occurrences = parseEmoji(input.text);
  const result: AnalysisResult = {
    mode: input.mode, original: input.text, occurrences, source: "rules", readings: [], variants: [],
  };
  if (isEmojiReaction(input.text, occurrences)) return reactionAnalysis(input, result);
  if (input.mode === "composer") return { ...result, variants: compose(input) };
  const phrases = copy[input.locale];
  if (input.mode === "checker" && occurrences.length === 0) {
    return { ...result, source: "none", notice: phrases.noEmoji };
  }
  const { cue, reading } = wording(input);
  const symbol = symbolReading(input, occurrences);
  const readings = [reading];
  if (symbol) readings.push(symbol);
  if (input.mode === "tone") {
    readings.unshift(phrases[`reader_${input.audience}`].replace("{cue}", () => quote(cue)));
    return { ...result, readings, overall: overallTone(input.text, input.locale) };
  }
  return { ...result, readings, variants: neutralVariants(input.text, occurrences) };
}
