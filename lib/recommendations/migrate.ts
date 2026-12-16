/**
 * One-time migration from the pre-closeout saves.
 *
 * Three shapes may exist in a browser:
 *
 * 1. `scent-match.preferences.v1` — the four-step quiz. It used
 *    `loved/mustHave/avoided` families and notes, all of which have canonical
 *    equivalents now.
 * 2. `scent-match.match-preferences.v1` — the long form. It used the canonical
 *    fields plus an `allergyNotes` bucket.
 * 3. `scent-match.match-preferences.v2` — the previous consolidated build. It
 *    also stored `allergyNotes`.
 *
 * Allergy selections become ordinary hard avoids. They were never an
 * ingredient or safety check, and the UI now says so. Legacy keys are only
 * removed after the rewritten save has been confirmed.
 */

import {
  SEASON_VALUES,
  type Audience,
  type NoteFamily,
  type Occasion,
  type Season,
} from "../catalog/types";
import { recommendationPreferencesSchema } from "./input";
import type { RecommendationPreferences } from "./types";

export const LEGACY_QUIZ_KEY = "scent-match.preferences.v1";
export const LEGACY_MATCH_KEY = "scent-match.match-preferences.v1";

const FAMILIES = new Set<string>([
  "Fresh",
  "Warm/Sweet",
  "Floral",
  "Woody/Musky",
  "Oud",
]);

const OCCASIONS = new Set<string>(["Daily", "Office", "Night Out", "Formal"]);

const AUDIENCES = new Set<string>(["masculine", "feminine", "unisex"]);

export interface LegacyMatchMigration {
  preferences: RecommendationPreferences;
  /** True when old allergy notes were folded into the avoid bucket. */
  movedAllergyNotes: boolean;
  /** True when the stored shape had to be rewritten. */
  converted: boolean;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFamily(value: string): value is NoteFamily {
  return FAMILIES.has(value);
}

function seasonToCode(value: unknown): "any" | "warm" | "cool" {
  if (!value || typeof value !== "string") return "any";
  if (!SEASON_VALUES.includes(value as Season)) return "any";
  if (value === "Warm weather") return "warm";
  if (value === "Cool weather") return "cool";
  return "any";
}

function budget(value: unknown): { budgetPhp?: number } {
  if (typeof value !== "number" || !Number.isFinite(value)) return {};
  const amount = Math.trunc(value);
  if (amount < 1) return {};
  return { budgetPhp: amount };
}

/**
 * Convert a canonical-shaped save, folding the old allergy bucket into avoid.
 * A saved object with no allergy key is already current and passes through.
 */
function canonicalFromLegacy(
  rawPreferences: unknown
): LegacyMatchMigration | null {
  if (!isRecord(rawPreferences)) return null;

  const direct = recommendationPreferencesSchema.safeParse(rawPreferences);
  if (direct.success) {
    return {
      preferences: direct.data,
      movedAllergyNotes: false,
      converted: false,
    };
  }

  // Every previous consolidated save carried `allergyNotes`, even when empty,
  // and `.strict()` rejects the unknown key. Strip it and merge its contents.
  if (!("allergyNotes" in rawPreferences)) return null;

  const { allergyNotes: allergyValue, ...rest } = rawPreferences;
  const allergyNotes = strings(allergyValue);
  const avoidNotes = unique([
    ...strings(rawPreferences.avoidNotes),
    ...allergyNotes,
  ]);

  const converted = recommendationPreferencesSchema.safeParse({
    ...rest,
    avoidNotes,
  });
  if (!converted.success) return null;

  return {
    preferences: converted.data,
    movedAllergyNotes: allergyNotes.length > 0,
    converted: true,
  };
}

/** Map the old four-step quiz object onto canonical preferences. */
export function mapLegacyQuizPreferences(
  raw: unknown
): RecommendationPreferences | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== 1) return null;

  const lovedNotes = unique(strings(raw.lovedNotes));
  const lovedFamilies = unique(strings(raw.lovedFamilies).filter(isFamily));
  const mustHaveNotes = new Set(strings(raw.mustHaveNotes));
  const mustHaveFamilies = new Set(
    strings(raw.mustHaveFamilies).filter(isFamily)
  );
  const avoidedNotes = new Set(strings(raw.avoidedNotes));
  const avoidedFamilies = new Set(
    strings(raw.avoidedFamilies).filter(isFamily)
  );

  // The old UI only offered loved items as must-haves, so a valid save is
  // already a subset. A hand-edited overlap is resolved in favour of the hard
  // exclusion: never turn an avoid into a requirement.
  const requiredNotes = lovedNotes.filter(
    (slug) => mustHaveNotes.has(slug) && !avoidedNotes.has(slug)
  );
  const requiredNoteSet = new Set(requiredNotes);
  const loveNotes = lovedNotes.filter(
    (slug) => !requiredNoteSet.has(slug) && !avoidedNotes.has(slug)
  );

  const requiredFamilies = lovedFamilies.filter(
    (family) => mustHaveFamilies.has(family) && !avoidedFamilies.has(family)
  );
  const requiredFamilySet = new Set(requiredFamilies);
  const families = lovedFamilies.filter(
    (family) => !requiredFamilySet.has(family) && !avoidedFamilies.has(family)
  );

  const candidate = {
    loveNotes,
    likeNotes: [],
    avoidNotes: [...avoidedNotes],
    requiredNotes,
    families,
    avoidFamilies: [...avoidedFamilies],
    requiredFamilies,
    occasions: strings([raw.occasion]).filter(
      (occasion): occasion is Occasion => OCCASIONS.has(occasion)
    ),
    season: seasonToCode(raw.season),
    audience:
      typeof raw.audience === "string" && AUDIENCES.has(raw.audience)
        ? (raw.audience as Audience)
        : "any",
    strictAudience: false,
    longevity: "any" as const,
    sillage: "any" as const,
    ...budget(raw.maxPricePhp),
  };

  const parsed = recommendationPreferencesSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/** Read a version-1 long-form envelope. */
export function mapLegacyMatchPreferences(
  raw: unknown
): LegacyMatchMigration | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== 1 || !("preferences" in raw)) return null;

  const migrated = canonicalFromLegacy(raw.preferences);
  return migrated ? { ...migrated, converted: true } : null;
}

/**
 * Read a version-2 envelope. New saves pass through unchanged; the previous
 * consolidated shape (with `allergyNotes`) is converted in place.
 */
export function mapStoredMatchPreferences(
  raw: unknown
): LegacyMatchMigration | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== 2 || !("preferences" in raw)) return null;

  return canonicalFromLegacy(raw.preferences);
}
