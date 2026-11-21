export function matchesCatalogText(entry: { name: string; keywords: string[] }, needle: string): boolean {
  return entry.name.toLowerCase().includes(needle)
    || entry.keywords.some(word => word.toLowerCase().includes(needle));
}
