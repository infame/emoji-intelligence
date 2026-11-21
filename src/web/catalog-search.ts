import { matchesCatalogText } from "../catalog-text";
import { parseEmoji } from "../emoji-parser";
import type { Entry } from "./catalog-entry";

export async function lookup<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Catalog request failed: ${response.status}`);
  return response.json() as Promise<T>;
}

type CatalogPage = { items: Entry[] };
let englishCatalog: Promise<CatalogPage> | undefined;

// Reuse the first download. A failed request can be retried from the search UI.
function loadEnglishCatalog(): Promise<CatalogPage> {
  englishCatalog ??= lookup<CatalogPage>("./api/emojis?locale=en").catch(error => {
    englishCatalog = undefined;
    throw error;
  });
  return englishCatalog;
}

// Search the catalog for each distinct symbol in reading order. The surrounding
// message stays in the input instead of becoming part of a GET URL.
function symbolQueries(term: string): string[] {
  const symbols = new Set(parseEmoji(term).map(match => match.canonical));
  if (!symbols.size) return [];

  const queries: string[] = [];
  let query = "";
  let length = 0;
  for (const symbol of symbols) {
    const encodedLength = encodeURIComponent(symbol).length;
    if (length + encodedLength > 4000) {
      queries.push(query);
      query = "";
      length = 0;
    }
    // Separators preserve grapheme boundaries, including adjacent regional indicators.
    query += (query ? " " : "") + symbol;
    length += encodedLength + 1;
  }
  queries.push(query);
  return queries;
}

export async function searchCatalog(term: string, privateQuery: boolean, signal: AbortSignal): Promise<Entry[]> {
  const queries = symbolQueries(term);
  if (!queries.length) {
    if (privateQuery) {
      const { items } = await loadEnglishCatalog();
      const needle = term.toLowerCase();
      return items.filter(entry => matchesCatalogText(entry, needle));
    }
    queries.push(term);
  }
  const entries: Entry[] = [];
  for (const q of queries) {
    const page = await lookup<CatalogPage>("./api/emojis?" + new URLSearchParams({ q }), signal);
    entries.push(...page.items);
  }
  return entries;
}
