import groups from "./data/emoji-18.0.json" with { type: "json" };

export interface EmojiOccurrence {
  original: string;
  canonical: string;
  start: number;
  end: number;
}

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
const canonicalBySpelling = new Map<string, string>();

// The first spelling in each generated group is the fully-qualified sequence.
for (const group of groups) {
  const canonical = group[0];
  for (const spelling of group) {
    canonicalBySpelling.set(spelling, canonical);
  }
}

export function parseEmoji(text: string): EmojiOccurrence[] {
  const occurrences: EmojiOccurrence[] = [];
  for (const { segment, index } of segmenter.segment(text)) {
    const canonical = canonicalBySpelling.get(segment);
    if (canonical === undefined) continue;

    occurrences.push({
      original: segment,
      canonical,
      start: index,
      end: index + segment.length,
    });
  }
  return occurrences;
}
