import copy from "./data/overall-tone.json" with { type: "json" };
import type { AnalysisInput } from "./analysis-input";

export interface OverallTone {
  source: "rules";
  reading: string;
  quote?: string;
}

type Cue = keyof typeof copy.cues;
type Match = { cue: Cue; start: number; end: number };

// Match complete words in either input language; the selected locale controls only the explanation.
function words(alternatives: string[], flags = "iu") {
  return new RegExp("(?<![\\p{L}\\p{N}])(?:" + alternatives.join("|") + ")(?![\\p{L}\\p{N}])", flags);
}

const cues = (Object.keys(copy.cues) as Cue[]).map(cue => ({
  cue, expression: words(copy.cues[cue].patterns, "igu"),
}));
const reported = words(copy.reported);
const negation = words(copy.negation);
const quoted = /"[^"]*(?:"|$)|“[^”]*(?:”|$)|«[^»]*(?:»|$)|‘[^’]*(?:’|$)|(?<!\p{L})'[^'\n]+(?:'|$)/gu;

function usable(text: string, match: RegExpExecArray, cue: Cue) {
  const clause = text.slice(0, match.index).split(/[.!?;\n]/u).at(-1) ?? "";
  const prefix = clause.split(/[,:]/u).at(-1) ?? "";
  const suffix = text.slice(match.index + match[0].length);
  // A quoted, reported or negated cue may describe somebody else's words or reverse their effect.
  if (reported.test(clause) || negation.test(prefix)) return false;
  // A cue used as the subject of a definition ("Urgent is the password") does not set the tone.
  if (/^\s+(?:is|was|means|stands for)\b|^\s*[=\u2014]/iu.test(suffix)) return false;
  if (cue === "condition" && /^if$/iu.test(match[0]) &&
      /\b(?:as|ask(?:ed)?|check|know|see|sure|wonder(?:ing)?|find out)\s*$/iu.test(prefix)) return false;
  // "To please" uses the verb rather than a courtesy marker.
  if (cue === "polite" && /\bto\s+$/iu.test(prefix)) return false;
  return true;
}

export function overallTone(text: string, locale: AnalysisInput["locale"]): OverallTone {
  const ranges = Array.from(text.matchAll(quoted), match => ({ start: match.index, end: match.index + match[0].length }));
  const found: Match[] = [];
  // More specific cues precede their shorter forms (for example, "not urgent" and "urgent").
  for (const { cue, expression } of cues) {
    for (const match of text.matchAll(expression)) {
      const start = match.index;
      const end = start + match[0].length;
      if (ranges.some(range => start < range.end && end > range.start) ||
          found.some(other => start < other.end && end > other.start) || !usable(text, match, cue)) continue;
      found.push({ cue, start, end });
      break;
    }
  }
  const [first, second] = found;
  if (!first) return { source: "rules", reading: copy.inconclusive[locale] };

  let reading = copy.cues[first.cue][locale];
  let start = first.start, end = first.end;
  // A single exact excerpt can support a combined reading when the two cues are close together.
  if (second && Math.max(end, second.end) - Math.min(start, second.start) <= 160) {
    start = Math.min(start, second.start);
    end = Math.max(end, second.end);
    if (first.cue === "timingQuestion" && second.cue === "relaxed") {
      reading = copy.resolvedQuestion[locale];
    } else if (first.cue === "relaxed" && second.cue === "urgency") {
      reading = copy.contrast[locale];
    } else {
      const ordered = first.start < second.start ? [first, second] : [second, first];
      reading = ordered.map(({ cue }) => copy.cues[cue][locale]).join(" ");
    }
  }
  // Include the rest of a short clause so "only if" can be read with its actual condition.
  const following = text.slice(end).match(/^[^.,;:!?\n]*/u)?.[0] ?? "";
  if (end - start + following.length <= 160) end += following.trimEnd().length;
  return { source: "rules", reading, quote: text.slice(start, end) };
}
