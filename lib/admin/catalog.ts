import type { SeasonCode } from "../catalog/types";

/**
 * Pure helpers shared by the admin form and the server data layer.
 * No database or Node-only imports.
 */

export const SEASON_LABEL_BY_CODE: Record<SeasonCode, string> = {
  all: "All season",
  warm: "Warm weather",
  cool: "Cool weather",
};

/**
 * Turn a display brand name into a kebab-case slug. Returns an empty string
 * when the name has no Latin letters or digits, so callers can show a clear
 * validation error instead of creating an unusable slug.
 */
export function slugifyBrandName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export const LONGEVITY_PRESETS = [
  { label: "Light (4–6 h)", level: 1 },
  { label: "Moderate (6–8 h)", level: 2 },
  { label: "Long-lasting (8–10 h)", level: 3 },
  { label: "Very long-lasting (10+ h)", level: 4 },
  { label: "Extremely long-lasting (12+ h)", level: 5 },
] as const;

export const SILLAGE_PRESETS = [
  { label: "Intimate", level: 2 },
  { label: "Moderate", level: 3 },
  { label: "Strong", level: 4 },
] as const;

export const AUDIENCE_OPTIONS = [
  { value: "masculine", label: "Masculine" },
  { value: "feminine", label: "Feminine" },
  { value: "unisex", label: "Unisex" },
] as const;

export const STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
] as const;
