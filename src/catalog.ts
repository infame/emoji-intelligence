import records from "./data/catalog-49.json" with { type: "json" };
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
  const [match] = parseEmoji(term);
  if (match && match.original === term) {
    const id = Array.from(match.canonical, (ch) => ch.codePointAt(0)!.toString(16)).join("-");
    const entry = getEntry(id, locale);
    return entry ? [entry] : [];
  }

  const needle = term.toLowerCase();
  return records
    .filter((record) => {
      if (!needle) return true;
      const { name, keywords } = record[locale];
      return name.toLowerCase().includes(needle)
        || keywords.some((word) => word.toLowerCase().includes(needle));
    })
    .map((record) => localized(record, locale));
}
