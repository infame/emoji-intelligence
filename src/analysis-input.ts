import type { CatalogLocale } from "./catalog";

export const modes = ["checker", "composer", "tone"] as const;
const styles = ["professional", "casual", "friendly", "playful"] as const;
const densities = ["minimal", "moderate", "expressive"] as const;
const audiences = ["colleague", "manager", "client", "friend"] as const;

export interface AnalysisInput {
  mode: typeof modes[number];
  text: string;
  locale: CatalogLocale;
  audience: typeof audiences[number];
  style: typeof styles[number];
  density: typeof densities[number];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function choice<T extends string>(values: readonly T[], value: unknown, fallback?: T): T | undefined {
  if (value === undefined) return fallback;
  return values.find(candidate => candidate === value);
}

export function readInput(value: unknown): AnalysisInput | string {
  if (!isRecord(value)) return "Send a JSON object.";
  const mode = choice(modes, value.mode);
  if (!mode) return "Choose checker, composer or tone.";
  if (typeof value.text !== "string" || !value.text.trim() || value.text.length > 1000) {
    return "Enter a message between 1 and 1,000 characters.";
  }
  const locale = choice(["en", "ru"] as const, value.locale, "en");
  const audience = choice(audiences, value.audience, "colleague");
  const style = choice(styles, value.style, "professional");
  const density = choice(densities, value.density, "moderate");
  if (!locale || !audience || !style || !density) return "Unsupported language, audience, style or density.";
  return { mode, text: value.text, locale, audience, style, density };
}
