import type { EmojiOccurrence } from "./emoji-parser";

// Use the parser's ranges so digits inside keycaps and letters inside flags stay part of the emoji.
export function isEmojiReaction(text: string, occurrences: EmojiOccurrence[]) {
  if (!occurrences.length) return false;
  let cursor = 0;
  const separators = /^[\p{White_Space}\p{Punctuation}]*$/u;
  for (const occurrence of occurrences) {
    if (!separators.test(text.slice(cursor, occurrence.start))) return false;
    cursor = occurrence.end;
  }
  return separators.test(text.slice(cursor));
}
