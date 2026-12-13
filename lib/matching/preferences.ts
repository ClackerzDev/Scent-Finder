/**
 * Quiz preferences: one versioned, validated object.
 *
 * The same schema runs in the browser before saving to `localStorage` and on
 * the server before scoring, so a tampered payload cannot widen a hard filter.
 * There is intentionally no allergy field: catalog notes are not ingredient or
 * allergen records, and an "allergy filter" would imply a guarantee we cannot
 * make.
 */

import { z } from "zod";
import {
  AUDIENCE_VALUES,
  NOTE_FAMILY_VALUES,
  OCCASION_VALUES,
  SEASON_VALUES,
  type NoteFamily,
  type Occasion,
  type Season,
} from "../catalog/types";

export const PREFERENCES_VERSION = 1;

export const MAX_LOVED_NOTES = 10;
export const MAX_AVOIDED_NOTES = 15;
export const MAX_MUST_HAVE = 3;
export const MAX_PRICE_PHP = 1_000_000;

export const AUDIENCE_PREFERENCE_VALUES = ["any", ...AUDIENCE_VALUES] as const;

export type AudiencePreference = (typeof AUDIENCE_PREFERENCE_VALUES)[number];

const noteSlugSchema = z
  .string()
  .min(1, "must not be empty")
  .max(64, "is too long")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case note slug");

const noteFamilySchema = z.enum(NOTE_FAMILY_VALUES);
const occasionSchema = z.enum(OCCASION_VALUES);
const seasonSchema = z.enum(SEASON_VALUES);

function requireUnique<T>(
  values: readonly T[],
  label: string,
  ctx: z.RefinementCtx
): void {
  const seen = new Set<T>();
  for (const value of values) {
    if (seen.has(value)) {
      ctx.addIssue({
        code: "custom",
        message: `${label} must not contain duplicates`,
        path: [label],
      });
      return;
    }
    seen.add(value);
  }
}

export const preferencesSchema = z
  .object({
    version: z.literal(PREFERENCES_VERSION),
    /** Family chips the user likes. Soft scoring, plus must-have candidates. */
    lovedFamilies: z.array(noteFamilySchema).max(NOTE_FAMILY_VALUES.length).default([]),
    /** Specific notes the user likes. Soft scoring, plus must-have candidates. */
    lovedNotes: z.array(noteSlugSchema).max(MAX_LOVED_NOTES).default([]),
    /** Hard requirement: every listed family must be in the curated profile. */
    mustHaveFamilies: z.array(noteFamilySchema).max(MAX_MUST_HAVE).default([]),
    /** Hard requirement: the fragrance must contain every listed note. */
    mustHaveNotes: z.array(noteSlugSchema).max(MAX_MUST_HAVE).default([]),
    /** Hard exclusion, using the curated family profile like the finder. */
    avoidedFamilies: z.array(noteFamilySchema).max(NOTE_FAMILY_VALUES.length).default([]),
    /** Hard exclusion by note. */
    avoidedNotes: z.array(noteSlugSchema).max(MAX_AVOIDED_NOTES).default([]),
    occasion: occasionSchema.nullable().default(null),
    season: seasonSchema.nullable().default(null),
    /** Hard maximum against the listed bottle price, not a per-millilitre price. */
    maxPricePhp: z.number().int().min(0).max(MAX_PRICE_PHP).nullable().default(null),
    audience: z.enum(AUDIENCE_PREFERENCE_VALUES).default("any"),
  })
  .strict()
  .superRefine((value, ctx) => {
    requireUnique(value.lovedFamilies, "lovedFamilies", ctx);
    requireUnique(value.lovedNotes, "lovedNotes", ctx);
    requireUnique(value.mustHaveFamilies, "mustHaveFamilies", ctx);
    requireUnique(value.mustHaveNotes, "mustHaveNotes", ctx);
    requireUnique(value.avoidedFamilies, "avoidedFamilies", ctx);
    requireUnique(value.avoidedNotes, "avoidedNotes", ctx);

    if (value.mustHaveFamilies.length + value.mustHaveNotes.length > MAX_MUST_HAVE) {
      ctx.addIssue({
        code: "custom",
        message: `choose at most ${MAX_MUST_HAVE} must-have items`,
        path: ["mustHaveFamilies"],
      });
    }

    const lovedFamilies = new Set<NoteFamily>(value.lovedFamilies);
    for (const family of value.mustHaveFamilies) {
      if (!lovedFamilies.has(family)) {
        ctx.addIssue({
          code: "custom",
          message: "must be one of the loved families",
          path: ["mustHaveFamilies"],
        });
        break;
      }
    }

    const lovedNotes = new Set<string>(value.lovedNotes);
    for (const note of value.mustHaveNotes) {
      if (!lovedNotes.has(note)) {
        ctx.addIssue({
          code: "custom",
          message: "must be one of the loved notes",
          path: ["mustHaveNotes"],
        });
        break;
      }
    }

    for (const family of value.avoidedFamilies) {
      if (lovedFamilies.has(family)) {
        ctx.addIssue({
          code: "custom",
          message: "cannot be both loved and avoided",
          path: ["avoidedFamilies"],
        });
        break;
      }
    }

    const avoidedNotes = new Set<string>(value.avoidedNotes);
    for (const note of value.lovedNotes) {
      if (avoidedNotes.has(note)) {
        ctx.addIssue({
          code: "custom",
          message: "cannot be both loved and avoided",
          path: ["avoidedNotes"],
        });
        break;
      }
    }

    if (value.lovedFamilies.length === 0 && value.lovedNotes.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "choose at least one loved family or note",
        path: ["lovedFamilies"],
      });
    }
  });

export type Preferences = z.infer<typeof preferencesSchema>;

/** A fresh object whose arrays are safe to spread and replace. */
export function createEmptyPreferences(): Preferences {
  return {
    version: PREFERENCES_VERSION,
    lovedFamilies: [],
    lovedNotes: [],
    mustHaveFamilies: [],
    mustHaveNotes: [],
    avoidedFamilies: [],
    avoidedNotes: [],
    occasion: null,
    season: null,
    maxPricePhp: null,
    audience: "any",
  };
}

export type { NoteFamily, Occasion, Season };
