import { z } from "zod";
import {
  AUDIENCE_VALUES,
  NOTE_FAMILY_VALUES,
  OCCASION_VALUES,
} from "../catalog/types";

/**
 * Validation for admin-created and admin-edited fragrances.
 *
 * Mirrors the seed schema's identity, classification, performance, and note
 * pyramid rules, while using explicit family weights and whole-peso prices.
 * Notes and families are limited to the existing catalog vocabularies; new
 * brands are allowed and created in the same transaction as the fragrance.
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const slug = z
  .string()
  .trim()
  .min(1, "Enter a slug.")
  .max(120, "Keep the slug to 120 characters or fewer.")
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers, and single hyphens.");

const noteSlug = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(SLUG_PATTERN, "must be a kebab-case note slug");

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

const isoDate = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Use a real calendar date in YYYY-MM-DD format.");

export const ADMIN_FRAGRANCE_STATUSES = [
  "draft",
  "published",
  "archived",
] as const;

export const ADMIN_CATALOG_SOURCES = ["seed", "admin"] as const;

export const adminFragranceNoteSchema = z
  .object({
    noteSlug,
    layer: z.enum(["top", "heart", "base"]),
    strength: z
      .number()
      .int("Strength must be a whole number.")
      .min(1, "Strength must be between 1 and 5.")
      .max(5, "Strength must be between 1 and 5."),
    dominant: z.boolean().default(false),
  })
  .strict();

export const adminFragranceFamilySchema = z
  .object({
    family: z.enum(NOTE_FAMILY_VALUES),
    weight: z
      .number()
      .int("Family weight must be a whole number.")
      .min(1, "Family weight must be between 1 and 5.")
      .max(5, "Family weight must be between 1 and 5."),
  })
  .strict();

export const adminFragranceInputSchema = z
  .object({
    slug,
    name: z
      .string()
      .trim()
      .min(1, "Enter the fragrance name.")
      .max(120, "Keep the name to 120 characters or fewer."),
    brandSlug: z
      .string()
      .trim()
      .max(80)
      .regex(SLUG_PATTERN, "Choose an existing brand or add a new one.")
      .nullable(),
    newBrandName: z
      .string()
      .trim()
      .min(1, "Enter a name for the new brand.")
      .max(80, "Keep the brand name to 80 characters or fewer.")
      .nullable(),
    concentration: z
      .string()
      .trim()
      .min(1, "Enter a concentration.")
      .max(80, "Keep the concentration to 80 characters or fewer."),
    audience: z.enum(AUDIENCE_VALUES),
    pricePhp: z
      .number()
      .int("Enter the price as a whole peso amount.")
      .min(1, "Price must be at least ₱1.")
      .max(1_000_000, "Price must be at most ₱1,000,000."),
    priceUpdatedAt: isoDate,
    status: z.enum(ADMIN_FRAGRANCE_STATUSES),
    seasonCode: z.enum(["all", "warm", "cool"]),
    longevity: z
      .string()
      .trim()
      .min(1, "Enter the longevity label.")
      .max(80, "Keep the longevity label to 80 characters or fewer."),
    longevityLevel: z
      .number()
      .int("Longevity level must be a whole number.")
      .min(1, "Longevity level must be between 1 and 5.")
      .max(5, "Longevity level must be between 1 and 5."),
    sillage: z
      .string()
      .trim()
      .min(1, "Enter the sillage label.")
      .max(80, "Keep the sillage label to 80 characters or fewer."),
    sillageLevel: z
      .number()
      .int("Sillage level must be a whole number.")
      .min(1, "Sillage level must be between 1 and 5.")
      .max(5, "Sillage level must be between 1 and 5."),
    description: z
      .string()
      .trim()
      .min(20, "Write an original description of at least 20 characters.")
      .max(2000, "Keep the description to 2000 characters or fewer."),
    occasions: z
      .array(z.enum(OCCASION_VALUES))
      .min(1, "Pick at least one occasion.")
      .max(4, "Pick no more than four occasions."),
    families: z
      .array(adminFragranceFamilySchema)
      .min(1, "Pick at least one family.")
      .max(5, "Pick no more than five families."),
    notes: z
      .array(adminFragranceNoteSchema)
      .min(3, "Add at least three notes.")
      .max(40, "Keep the note pyramid to 40 rows or fewer."),
  })
  .strict()
  .superRefine((input, ctx) => {
    const hasExisting = input.brandSlug !== null;
    const hasNew = input.newBrandName !== null;
    if (hasExisting === hasNew) {
      ctx.addIssue({
        code: "custom",
        path: ["brandSlug"],
        message: "Choose an existing brand or enter a new brand name, not both.",
      });
    }

    if (new Set(input.occasions).size !== input.occasions.length) {
      ctx.addIssue({
        code: "custom",
        path: ["occasions"],
        message: "Remove duplicate occasions.",
      });
    }

    const seenFamilies = new Set<string>();
    for (const row of input.families) {
      if (seenFamilies.has(row.family)) {
        ctx.addIssue({
          code: "custom",
          path: ["families"],
          message: `Family "${row.family}" appears more than once.`,
        });
      }
      seenFamilies.add(row.family);
    }

    const seenNotes = new Set<string>();
    for (const row of input.notes) {
      if (seenNotes.has(row.noteSlug)) {
        ctx.addIssue({
          code: "custom",
          path: ["notes"],
          message: `Note "${row.noteSlug}" appears more than once.`,
        });
      }
      seenNotes.add(row.noteSlug);
    }

    const layers = new Set(input.notes.map((row) => row.layer));
    if (!layers.has("top") || !layers.has("heart") || !layers.has("base")) {
      ctx.addIssue({
        code: "custom",
        path: ["notes"],
        message: "The note pyramid needs at least one top, heart, and base note.",
      });
    }

    if (!input.notes.some((row) => row.dominant)) {
      ctx.addIssue({
        code: "custom",
        path: ["notes"],
        message: "Mark at least one note as dominant.",
      });
    }
  });

export type AdminFragranceInput = z.infer<typeof adminFragranceInputSchema>;

export const adminUserActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("promote") }).strict(),
  z.object({ action: z.literal("demote") }).strict(),
  z.object({
    action: z.literal("ban"),
    reason: z
      .string()
      .trim()
      .max(200, "Keep the ban reason to 200 characters or fewer.")
      .optional(),
  }).strict(),
  z.object({ action: z.literal("unban") }).strict(),
]);

export type AdminUserActionInput = z.infer<typeof adminUserActionSchema>;

export const adminSubmissionActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("approve"),
      reviewNote: z
        .string()
        .trim()
        .max(
          500,
          "Keep the review note to 500 characters or fewer."
        )
        .optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("reject"),
      reviewNote: z
        .string()
        .trim()
        .max(
          500,
          "Keep the review note to 500 characters or fewer."
        )
        .optional(),
    })
    .strict(),
]);

export type AdminSubmissionActionInput = z.infer<
  typeof adminSubmissionActionSchema
>;
