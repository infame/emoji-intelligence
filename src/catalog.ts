import records from "./data/catalog-49.json" with { type: "json" };
import { matchesCatalogText } from "./catalog-text";
import { parseEmoji } from "./emoji-parser";

export type CatalogLocale = "en" | "ru";

interface CatalogRecord {
  id: string;
  emoji: string;
  en: { name: string; keywords: string[] };
  ru: { name: string; keywords: string[] };
}

const byId = new Map(records.map((record) => [record.id, record]));

function localized(record: CatalogRecord, locale: CatalogLocale) {
  return { id: record.id, emoji: record.emoji, ...record[locale] };
}

export function getEntry(id: string, locale: CatalogLocale) {
  const record = byId.get(id);
  return record && localized(record, locale);
}

export function searchEntries(query: string, locale: CatalogLocale) {
  const term = query.trim();
  const symbols = new Set(parseEmoji(term).map(match => match.canonical));
  if (symbols.size) {
    const entries = [];
    for (const symbol of symbols) {
      const id = Array.from(symbol, (ch) => ch.codePointAt(0)!.toString(16)).join("-");
      const entry = getEntry(id, locale);
      if (entry) entries.push(entry);
    }
    return entries;
  }

  const needle = term.toLowerCase();
  return records
    .filter(record => matchesCatalogText(record[locale], needle))
    .map((record) => localized(record, locale));
}
