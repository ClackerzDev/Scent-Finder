/**
 * One-time migration from the two pre-merge saves.
 *
 * Before this consolidation the quiz stored a different shape under
 * `scent-match.preferences.v1` and the long form stored the canonical shape
 * under `scent-match.match-preferences.v1`. We fold both into the canonical
 * preferences so testers do not lose their answers.
 *
 * The quiz had no allergy field and treated "avoid" as a hard filter. Those
 * avoided notes move to the soft `avoidNotes` bucket; allergies must be chosen
 * again in the unified form. The quiz's family-level exclusions have no
 * canonical equivalent and are dropped.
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

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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

/** Map the old four-step quiz object onto canonical preferences. */
export function mapLegacyQuizPreferences(
  raw: unknown
): RecommendationPreferences | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== 1) return null;

  const lovedNotes = strings(raw.lovedNotes);
  const lovedFamilies = strings(raw.lovedFamilies).filter(
    (family): family is NoteFamily => FAMILIES.has(family)
  );

  // The canonical engine treats required notes as their own bucket, so a note
  // cannot be both loved and required. Keep the stronger "must include" claim.
  const requiredSet = new Set(
    strings(raw.mustHaveNotes).filter((slug) => lovedNotes.includes(slug))
  );
  const loveNotes = lovedNotes.filter((slug) => !requiredSet.has(slug));
  const requiredNotes = [...requiredSet];

  const candidate = {
    loveNotes,
    likeNotes: [],
    avoidNotes: strings(raw.avoidedNotes),
    allergyNotes: [],
    requiredNotes,
    families: lovedFamilies,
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

/** Read the old long-form envelope, which already used canonical fields. */
export function mapLegacyMatchPreferences(
  raw: unknown
): RecommendationPreferences | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== 1 || !("preferences" in raw)) return null;

  const parsed = recommendationPreferencesSchema.safeParse(raw.preferences);
  return parsed.success ? parsed.data : null;
}
