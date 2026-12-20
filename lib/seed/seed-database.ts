import { and, eq, notInArray } from "drizzle-orm";
import { seedCatalog } from "../../data/seed/catalog";
import type { NoteFamily } from "../catalog/types";
import { OCCASIONS } from "../catalog/types";
import type { Database } from "../db/client";
import {
  brands,
  fragranceFamilies,
  fragranceNotes,
  fragrances,
  fragranceTags,
  noteAliases,
  noteFamilies,
  noteFamilyMembers,
  notes,
  tags,
} from "../db/schema";
import { seedCatalogSchema, validateCatalog } from "./schema";

export interface SeedResult {
  brands: number;
  notes: number;
  fragrances: number;
}

const OCCASION_TAGS = OCCASIONS.filter((occasion) => occasion !== "All");

function familySlug(name: NoteFamily): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function occasionSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function formatIssues(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
}

/**
 * Idempotent catalog seed.
 *
 * - Upserts brands, notes, families, and tags by slug.
 * - Upserts only seed-owned fragrances (`catalog_source = 'seed'`). Fragrances
 *   created or edited in the admin dashboard are owned by `admin` and are left
 *   untouched, even when they share a slug with the seed file.
 * - Replaces each writable fragrance's note/tag/family links, so removing a
 *   note from the seed file removes it from seed-owned rows on the next run.
 * - Deletes seed-owned fragrances whose slug is no longer in the seed catalog.
 * - Leaves unused notes and admin-owned brands/fragrances in place; a note may
 *   be referenced by a user's saved preferences, so cleanup is separate.
 * - Validates the whole catalog before writing anything.
 */
export async function seedDatabase(db: Database): Promise<SeedResult> {
  const parsed = seedCatalogSchema.safeParse(seedCatalog);
  if (!parsed.success) {
    throw new Error(`Seed catalog failed schema validation:\n${formatIssues(parsed.error.issues)}`);
  }

  const catalog = parsed.data;
  const { errors } = validateCatalog(catalog);
  if (errors.length > 0) {
    throw new Error(`Seed catalog is inconsistent:\n${errors.join("\n")}`);
  }

  // Families are a fixed list; upsert so names/order stay in sync.
  for (const [index, family] of (
    ["Fresh", "Warm/Sweet", "Floral", "Woody/Musky", "Oud"] as NoteFamily[]
  ).entries()) {
    await db
      .insert(noteFamilies)
      .values({ slug: familySlug(family), name: family, sortOrder: index })
      .onConflictDoUpdate({
        target: noteFamilies.slug,
        set: { name: family, sortOrder: index },
      });
  }

  const familyRows = await db.select().from(noteFamilies);
  const familyIdByName = new Map(familyRows.map((row) => [row.name, row.id]));

  for (const note of catalog.notes) {
    await db
      .insert(notes)
      .values({ slug: note.slug, name: note.name })
      .onConflictDoUpdate({
        target: notes.slug,
        set: { name: note.name },
      });
  }

  const noteRows = await db.select().from(notes);
  const noteIdBySlug = new Map(noteRows.map((row) => [row.slug, row.id]));

  // Aliases and note→family links are small and fully derived from the seed.
  await db.delete(noteAliases);
  if (catalog.notes.length > 0) {
    await db.insert(noteAliases).values(
      catalog.notes.flatMap((note) => {
        const noteId = noteIdBySlug.get(note.slug);
        if (noteId === undefined) return [];
        return (note.aliases ?? []).map((alias) => ({ noteId, alias }));
      })
    );
  }

  await db.delete(noteFamilyMembers);
  if (catalog.notes.length > 0) {
    await db.insert(noteFamilyMembers).values(
      catalog.notes.flatMap((note) => {
        const noteId = noteIdBySlug.get(note.slug);
        if (noteId === undefined) return [];
        return note.families.flatMap((familyName) => {
          const familyId = familyIdByName.get(familyName);
          if (familyId === undefined) return [];
          return [{ noteId, familyId, weight: 3 }];
        });
      })
    );
  }

  for (const brand of catalog.brands) {
    await db
      .insert(brands)
      .values({ slug: brand.slug, name: brand.name })
      .onConflictDoUpdate({
        target: brands.slug,
        set: { name: brand.name },
      });
  }

  const brandRows = await db.select().from(brands);
  const brandIdBySlug = new Map(brandRows.map((row) => [row.slug, row.id]));

  for (const occasion of OCCASION_TAGS) {
    await db
      .insert(tags)
      .values({ slug: occasionSlug(occasion), name: occasion, kind: "occasion" })
      .onConflictDoUpdate({
        target: tags.slug,
        set: { name: occasion, kind: "occasion" },
      });
  }

  const tagRows = await db.select().from(tags);
  const tagIdBySlug = new Map(
    tagRows
      .filter((row) => row.kind === "occasion")
      .map((row) => [row.slug, row.id])
  );

  const existingFragranceRows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      catalogSource: fragrances.catalogSource,
    })
    .from(fragrances);
  const existingFragranceBySlug = new Map(
    existingFragranceRows.map((row) => [row.slug, row])
  );

  let seededFragranceCount = 0;

  for (const fragrance of catalog.fragrances) {
    const existing = existingFragranceBySlug.get(fragrance.slug);
    if (existing && existing.catalogSource !== "seed") {
      // An admin created or took ownership of this slug; never overwrite it.
      continue;
    }

    const brandId = brandIdBySlug.get(fragrance.brand);
    if (brandId === undefined) {
      throw new Error(`${fragrance.slug}: brand "${fragrance.brand}" was not inserted`);
    }

    const values = {
      brandId,
      slug: fragrance.slug,
      name: fragrance.name,
      concentration: fragrance.concentration,
      audience: fragrance.audience,
      pricePhp: fragrance.pricePhp,
      priceUpdatedAt: fragrance.priceUpdatedAt,
      season: fragrance.season,
      seasonCode: fragrance.seasonCode,
      longevity: fragrance.longevity,
      longevityLevel: fragrance.longevityLevel,
      sillage: fragrance.sillage,
      sillageLevel: fragrance.sillageLevel,
      description: fragrance.description,
      status: "published" as const,
    };

    const [row] = existing
      ? await db
          .update(fragrances)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(fragrances.id, existing.id))
          .returning({ id: fragrances.id })
      : await db
          .insert(fragrances)
          .values({ ...values, catalogSource: "seed" })
          .returning({ id: fragrances.id });

    if (!row) {
      throw new Error(`${fragrance.slug}: write did not return an id`);
    }
    seededFragranceCount += 1;

    await db.delete(fragranceNotes).where(eq(fragranceNotes.fragranceId, row.id));
    await db.insert(fragranceNotes).values(
      fragrance.notes.map((link) => {
        const noteId = noteIdBySlug.get(link.note);
        if (noteId === undefined) {
          throw new Error(`${fragrance.slug}: note "${link.note}" was not inserted`);
        }
        return {
          fragranceId: row.id,
          noteId,
          layer: link.layer,
          strength: link.strength,
          isDominant: link.dominant ?? false,
        };
      })
    );

    await db.delete(fragranceTags).where(eq(fragranceTags.fragranceId, row.id));
    await db.insert(fragranceTags).values(
      fragrance.occasions.map((occasion, index) => {
        const tagId = tagIdBySlug.get(occasionSlug(occasion));
        if (tagId === undefined) {
          throw new Error(`${fragrance.slug}: occasion tag "${occasion}" was not inserted`);
        }
        return { fragranceId: row.id, tagId, sortOrder: index };
      })
    );

    await db
      .delete(fragranceFamilies)
      .where(eq(fragranceFamilies.fragranceId, row.id));
    await db.insert(fragranceFamilies).values(
      fragrance.families.map((familyName, index) => {
        const familyId = familyIdByName.get(familyName);
        if (familyId === undefined) {
          throw new Error(`${fragrance.slug}: family "${familyName}" was not inserted`);
        }
        return {
          fragranceId: row.id,
          familyId,
          weight: Math.max(1, 5 - index),
        };
      })
    );
  }

  // Remove seed-owned rows that were deleted from the seed file. Admin-owned
  // rows stay, including one whose slug was removed from the seed file.
  await db
    .delete(fragrances)
    .where(
      and(
        eq(fragrances.catalogSource, "seed"),
        notInArray(
          fragrances.slug,
          catalog.fragrances.map((item) => item.slug)
        )
      )
    );

  return {
    brands: catalog.brands.length,
    notes: catalog.notes.length,
    fragrances: seededFragranceCount,
  };
}
