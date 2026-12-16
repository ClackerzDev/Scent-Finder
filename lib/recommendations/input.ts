import { z } from "zod";
import { NOTE_FAMILIES, OCCASIONS } from "../catalog/types";

/**
 * Preference validation shared by the API and the match flow.
 *
 * The API is the authority: it validates the same schema and then checks that
 * every note slug exists in the published catalog. The client uses the base
 * schema to restore localStorage safely, and the request schema before submit.
 *
 * Notes and families are mutually exclusive across buckets. A hard avoid is
 * never silently downgraded to a soft preference.
 */

export const PREFERENCE_LIMITS = {
  loveNotes: 10,
  likeNotes: 8,
  // 16 covers the two previous saves (8 avoid + 8 allergy notes) without
  // dropping a selection when the allergy bucket is folded into avoid.
  avoidNotes: 16,
  requiredNotes: 5,
  families: 5,
  avoidFamilies: 5,
  requiredFamilies: 5,
  occasions: 4,
} as const;

export const MAX_BUDGET_PHP = 1_000_000;

const noteSlug = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case note slug");

const noteSlugList = (max: number) =>
  z.array(noteSlug).max(max).default([]);

const familySchema = z.enum(NOTE_FAMILIES);
const occasionSchema = z.enum(
  OCCASIONS.filter((occasion): occasion is Exclude<(typeof OCCASIONS)[number], "All"> =>
    occasion !== "All"
  )
);

const seasonSchema = z.enum(["any", "warm", "cool"]);
const audienceSchema = z.enum(["any", "masculine", "feminine", "unisex"]);
const longevitySchema = z.enum(["any", "moderate", "long", "very-long"]);
const sillageSchema = z.enum(["any", "intimate", "moderate", "strong"]);

export const recommendationPreferencesSchema = z
  .object({
    loveNotes: noteSlugList(PREFERENCE_LIMITS.loveNotes),
    likeNotes: noteSlugList(PREFERENCE_LIMITS.likeNotes),
    avoidNotes: noteSlugList(PREFERENCE_LIMITS.avoidNotes),
    requiredNotes: noteSlugList(PREFERENCE_LIMITS.requiredNotes),
    families: z.array(familySchema).max(PREFERENCE_LIMITS.families).default([]),
    avoidFamilies: z
      .array(familySchema)
      .max(PREFERENCE_LIMITS.avoidFamilies)
      .default([]),
    requiredFamilies: z
      .array(familySchema)
      .max(PREFERENCE_LIMITS.requiredFamilies)
      .default([]),
    occasions: z
      .array(occasionSchema)
      .max(PREFERENCE_LIMITS.occasions)
      .default([]),
    season: seasonSchema.default("any"),
    budgetPhp: z
      .number()
      .int()
      .min(1, "Budget must be at least ₱1")
      .max(MAX_BUDGET_PHP)
      .optional(),
    audience: audienceSchema.default("any"),
    strictAudience: z.boolean().default(false),
    longevity: longevitySchema.default("any"),
    sillage: sillageSchema.default("any"),
  })
  .strict()
  .superRefine((preferences, ctx) => {
    const duplicateChecks: {
      path: keyof typeof PREFERENCE_LIMITS;
      values: readonly string[];
    }[] = [
      { path: "loveNotes", values: preferences.loveNotes },
      { path: "likeNotes", values: preferences.likeNotes },
      { path: "avoidNotes", values: preferences.avoidNotes },
      { path: "requiredNotes", values: preferences.requiredNotes },
      { path: "families", values: preferences.families },
      { path: "avoidFamilies", values: preferences.avoidFamilies },
      { path: "requiredFamilies", values: preferences.requiredFamilies },
      { path: "occasions", values: preferences.occasions },
    ];

    for (const check of duplicateChecks) {
      if (new Set(check.values).size !== check.values.length) {
        ctx.addIssue({
          code: "custom",
          path: [check.path],
          message: "Remove duplicate selections.",
        });
      }
    }

    const noteGroups: { label: string; values: readonly string[] }[] = [
      { label: "loved", values: preferences.loveNotes },
      { label: "liked", values: preferences.likeNotes },
      { label: "avoided", values: preferences.avoidNotes },
      { label: "required", values: preferences.requiredNotes },
    ];

    for (let left = 0; left < noteGroups.length; left += 1) {
      for (let right = left + 1; right < noteGroups.length; right += 1) {
        const overlap = noteGroups[left].values.filter((value) =>
          noteGroups[right].values.includes(value)
        );
        if (overlap.length > 0) {
          ctx.addIssue({
            code: "custom",
            path: ["loveNotes"],
            message: `A note cannot be both ${noteGroups[left].label} and ${noteGroups[right].label}.`,
          });
        }
      }
    }

    const familyGroups: { label: string; values: readonly string[] }[] = [
      { label: "loved", values: preferences.families },
      { label: "avoided", values: preferences.avoidFamilies },
      { label: "required", values: preferences.requiredFamilies },
    ];

    for (let left = 0; left < familyGroups.length; left += 1) {
      for (let right = left + 1; right < familyGroups.length; right += 1) {
        const overlap = familyGroups[left].values.filter((value) =>
          familyGroups[right].values.includes(value)
        );
        if (overlap.length > 0) {
          ctx.addIssue({
            code: "custom",
            path: ["families"],
            message: `A family cannot be both ${familyGroups[left].label} and ${familyGroups[right].label}.`,
          });
        }
      }
    }
  });

export const recommendationRequestSchema = recommendationPreferencesSchema.refine(
  (preferences) =>
    preferences.loveNotes.length > 0 ||
    preferences.likeNotes.length > 0 ||
    preferences.requiredNotes.length > 0 ||
    preferences.families.length > 0 ||
    preferences.occasions.length > 0 ||
    preferences.season !== "any" ||
    preferences.audience !== "any" ||
    preferences.longevity !== "any" ||
    preferences.sillage !== "any",
  {
    message:
      "Choose at least one taste preference. Budget and avoid filters alone are not enough to rank fragrances.",
    path: ["loveNotes"],
  }
);

export type RecommendationPreferencesInput = z.infer<
  typeof recommendationPreferencesSchema
>;
export type RecommendationRequestInput = z.infer<
  typeof recommendationRequestSchema
>;
