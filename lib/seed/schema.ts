import { z } from "zod";

/**
 * Runtime shape of `data/seed/catalog.ts`.
 *
 * The seeder parses the catalog with this schema before writing anything, so a
 * typo in a note slug or an unlisted family fails the seed instead of producing
 * a half-populated catalog. Referential integrity (every note slug exists, every
 * brand slug exists) is checked separately in `validateCatalog`, because Zod
 * cannot see across arrays.
 */

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be a kebab-case slug");

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");

export const noteFamilySchema = z.enum([
  "Fresh",
  "Warm/Sweet",
  "Floral",
  "Woody/Musky",
  "Oud",
]);

export const occasionSchema = z.enum([
  "Daily",
  "Office",
  "Night Out",
  "Formal",
]);

export const audienceSchema = z.enum(["masculine", "feminine", "unisex"]);

export const noteLayerSchema = z.enum(["top", "heart", "base"]);

export const seasonCodeSchema = z.enum(["all", "warm", "cool"]);

export const seedBrandSchema = z.object({
  slug,
  name: z.string().min(1),
});

export const seedNoteSchema = z.object({
  slug,
  name: z.string().min(1),
  families: z.array(noteFamilySchema).min(1),
  aliases: z.array(z.string().min(1)).optional(),
});

export const seedFragranceNoteSchema = z.object({
  note: slug,
  layer: noteLayerSchema,
  strength: z.number().int().min(1).max(5),
  dominant: z.boolean().optional(),
});

export const seedFragranceSchema = z.object({
  slug,
  name: z.string().min(1),
  brand: slug,
  concentration: z.string().min(1),
  audience: audienceSchema,
  pricePhp: z.number().int().positive(),
  priceUpdatedAt: isoDate,
  season: z.string().min(1),
  seasonCode: seasonCodeSchema,
  longevity: z.string().min(1),
  longevityLevel: z.number().int().min(1).max(5),
  sillage: z.string().min(1),
  sillageLevel: z.number().int().min(1).max(5),
  description: z.string().min(20),
  occasions: z.array(occasionSchema).min(1),
  families: z.array(noteFamilySchema).min(1),
  notes: z.array(seedFragranceNoteSchema).min(3),
});

export const seedCatalogSchema = z.object({
  brands: z.array(seedBrandSchema).min(1),
  notes: z.array(seedNoteSchema).min(1),
  fragrances: z.array(seedFragranceSchema).min(1),
});

export type SeedBrand = z.infer<typeof seedBrandSchema>;
export type SeedNote = z.infer<typeof seedNoteSchema>;
export type SeedFragranceNote = z.infer<typeof seedFragranceNoteSchema>;
export type SeedFragrance = z.infer<typeof seedFragranceSchema>;
export type SeedCatalog = z.infer<typeof seedCatalogSchema>;

export interface CatalogProblems {
  errors: string[];
}

/** Cross-array checks that Zod cannot express. */
export function validateCatalog(catalog: SeedCatalog): CatalogProblems {
  const errors: string[] = [];

  const brandSlugs = new Set<string>();
  for (const brand of catalog.brands) {
    if (brandSlugs.has(brand.slug)) errors.push(`duplicate brand slug: ${brand.slug}`);
    brandSlugs.add(brand.slug);
  }

  const noteSlugs = new Set<string>();
  const noteNames = new Set<string>();
  for (const note of catalog.notes) {
    if (noteSlugs.has(note.slug)) errors.push(`duplicate note slug: ${note.slug}`);
    if (noteNames.has(note.name.toLowerCase())) {
      errors.push(`duplicate note name: ${note.name}`);
    }
    noteSlugs.add(note.slug);
    noteNames.add(note.name.toLowerCase());
  }

  const fragranceSlugs = new Set<string>();
  const usedNotes = new Set<string>();
  const usedBrands = new Set<string>();
  for (const fragrance of catalog.fragrances) {
    usedBrands.add(fragrance.brand);
    for (const link of fragrance.notes) usedNotes.add(link.note);
    if (fragranceSlugs.has(fragrance.slug)) {
      errors.push(`duplicate fragrance slug: ${fragrance.slug}`);
    }
    fragranceSlugs.add(fragrance.slug);

    if (!brandSlugs.has(fragrance.brand)) {
      errors.push(`${fragrance.slug}: unknown brand "${fragrance.brand}"`);
    }

    if (new Set(fragrance.occasions).size !== fragrance.occasions.length) {
      errors.push(`${fragrance.slug}: duplicate occasions`);
    }

    if (new Set(fragrance.families).size !== fragrance.families.length) {
      errors.push(`${fragrance.slug}: duplicate families`);
    }

    const seenNotes = new Set<string>();
    for (const link of fragrance.notes) {
      if (!noteSlugs.has(link.note)) {
        errors.push(`${fragrance.slug}: unknown note "${link.note}"`);
      }
      if (seenNotes.has(link.note)) {
        errors.push(`${fragrance.slug}: note "${link.note}" appears twice`);
      }
      seenNotes.add(link.note);
    }

    const dominant = fragrance.notes.filter((link) => link.dominant);
    if (dominant.length === 0) {
      errors.push(`${fragrance.slug}: needs at least one dominant note`);
    }

    const layers = new Set(fragrance.notes.map((link) => link.layer));
    if (!layers.has("top") || !layers.has("heart") || !layers.has("base")) {
      errors.push(`${fragrance.slug}: needs top, heart, and base notes`);
    }
  }

  for (const note of catalog.notes) {
    if (!usedNotes.has(note.slug)) errors.push(`unused note: ${note.slug}`);
  }

  for (const brand of catalog.brands) {
    if (!usedBrands.has(brand.slug)) errors.push(`unused brand: ${brand.slug}`);
  }

  return { errors };
}
