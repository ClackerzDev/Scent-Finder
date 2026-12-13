import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  NOTE_FAMILIES,
  OCCASIONS,
  type Audience,
  type NoteFamily,
  type NoteLayer,
  type Occasion,
} from "../catalog/types";
import { getDb } from "../db/client";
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
import type {
  CandidateNote,
  RecommendationCandidate,
  RecommendationOptionNote,
  RecommendationOptions,
} from "../recommendations/types";

/**
 * Recommendation reads.
 *
 * These are separate from `lib/dal/catalog.ts` because scoring needs note slugs,
 * per-fragrance strengths, and dominance flags that the finder payload does not
 * carry. Both are cached under the same `catalog` tag, so one reseed invalidates
 * the whole storefront.
 */

const CATALOG_TAG = "catalog";

const FAMILY_SET = new Set<string>(NOTE_FAMILIES);
const OCCASION_SET = new Set<string>(
  OCCASIONS.filter((occasion) => occasion !== "All")
);

function isFamily(name: string): name is NoteFamily {
  return FAMILY_SET.has(name);
}

function isOccasion(name: string): name is Occasion {
  return OCCASION_SET.has(name);
}

function layerRank(layer: NoteLayer): number {
  return layer === "top" ? 0 : layer === "heart" ? 1 : 2;
}

/**
 * One row per (fragrance, note, layer) is allowed by the schema. Scoring wants
 * one row per note; keep the strongest row and merge dominance. On a strength
 * tie, the earlier layer (top before heart before base) is kept.
 */
function dedupeNotes(rows: CandidateNote[]): CandidateNote[] {
  const bySlug = new Map<string, CandidateNote>();
  for (const row of rows) {
    const existing = bySlug.get(row.slug);
    if (!existing) {
      bySlug.set(row.slug, row);
      continue;
    }
    const stronger =
      row.strength > existing.strength ||
      (row.strength === existing.strength &&
        layerRank(row.layer) < layerRank(existing.layer))
        ? row
        : existing;
    bySlug.set(row.slug, {
      ...stronger,
      strength: Math.max(existing.strength, row.strength),
      isDominant: existing.isDominant || row.isDominant,
    });
  }
  return [...bySlug.values()].sort(
    (a, b) => b.strength - a.strength || a.name.localeCompare(b.name)
  );
}

/** Every published fragrance, with the fields the scorer reads. */
export async function listRecommendationCandidates(): Promise<
  RecommendationCandidate[]
> {
  "use cache";
  cacheLife("max");
  cacheTag(CATALOG_TAG);

  const db = await getDb();

  const rows = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      brand: brands.name,
      concentration: fragrances.concentration,
      audience: fragrances.audience,
      pricePhp: fragrances.pricePhp,
      priceUpdatedAt: fragrances.priceUpdatedAt,
      description: fragrances.description,
      season: fragrances.season,
      seasonCode: fragrances.seasonCode,
      longevity: fragrances.longevity,
      longevityLevel: fragrances.longevityLevel,
      sillage: fragrances.sillage,
      sillageLevel: fragrances.sillageLevel,
    })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(eq(fragrances.status, "published"))
    .orderBy(asc(fragrances.id));

  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [familyRows, noteRows, tagRows] = await Promise.all([
    db
      .select({
        fragranceId: fragranceFamilies.fragranceId,
        name: noteFamilies.name,
        weight: fragranceFamilies.weight,
      })
      .from(fragranceFamilies)
      .innerJoin(noteFamilies, eq(fragranceFamilies.familyId, noteFamilies.id))
      .where(inArray(fragranceFamilies.fragranceId, ids))
      .orderBy(desc(fragranceFamilies.weight), asc(noteFamilies.sortOrder)),
    db
      .select({
        fragranceId: fragranceNotes.fragranceId,
        slug: notes.slug,
        name: notes.name,
        layer: fragranceNotes.layer,
        strength: fragranceNotes.strength,
        isDominant: fragranceNotes.isDominant,
      })
      .from(fragranceNotes)
      .innerJoin(notes, eq(fragranceNotes.noteId, notes.id))
      .where(inArray(fragranceNotes.fragranceId, ids)),
    db
      .select({
        fragranceId: fragranceTags.fragranceId,
        name: tags.name,
      })
      .from(fragranceTags)
      .innerJoin(tags, eq(fragranceTags.tagId, tags.id))
      .where(
        and(inArray(fragranceTags.fragranceId, ids), eq(tags.kind, "occasion"))
      )
      .orderBy(asc(fragranceTags.sortOrder)),
  ]);

  const familiesByFragrance = new Map<
    number,
    { name: NoteFamily; weight: number }[]
  >();
  for (const row of familyRows) {
    if (!isFamily(row.name)) continue;
    const list = familiesByFragrance.get(row.fragranceId) ?? [];
    list.push({ name: row.name, weight: row.weight });
    familiesByFragrance.set(row.fragranceId, list);
  }

  const notesByFragrance = new Map<number, CandidateNote[]>();
  for (const row of noteRows) {
    const list = notesByFragrance.get(row.fragranceId) ?? [];
    list.push({
      slug: row.slug,
      name: row.name,
      layer: row.layer,
      strength: row.strength,
      isDominant: row.isDominant,
    });
    notesByFragrance.set(row.fragranceId, list);
  }

  const occasionsByFragrance = new Map<number, Occasion[]>();
  for (const row of tagRows) {
    if (!isOccasion(row.name)) continue;
    const list = occasionsByFragrance.get(row.fragranceId) ?? [];
    list.push(row.name);
    occasionsByFragrance.set(row.fragranceId, list);
  }

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    concentration: row.concentration,
    audience: row.audience as Audience,
    pricePhp: row.pricePhp,
    priceUpdatedAt: row.priceUpdatedAt,
    description: row.description,
    season: row.season,
    seasonCode: row.seasonCode,
    longevity: row.longevity,
    longevityLevel: row.longevityLevel,
    sillage: row.sillage,
    sillageLevel: row.sillageLevel,
    occasions: occasionsByFragrance.get(row.id) ?? [],
    families: familiesByFragrance.get(row.id) ?? [],
    notes: dedupeNotes(notesByFragrance.get(row.id) ?? []),
  }));
}

/**
 * Match choices: only notes that actually appear in a published fragrance, so
 * every option is guaranteed to be able to influence a result.
 */
export async function getRecommendationOptions(): Promise<RecommendationOptions> {
  "use cache";
  cacheLife("max");
  cacheTag(CATALOG_TAG);

  const db = await getDb();

  const [fragranceRows, noteRows, familyRows, aliasRows] = await Promise.all([
    db
      .select({ id: fragrances.id, pricePhp: fragrances.pricePhp })
      .from(fragrances)
      .where(eq(fragrances.status, "published")),
    db
      .select({
        slug: notes.slug,
        name: notes.name,
        family: noteFamilies.name,
      })
      .from(notes)
      .innerJoin(
        fragranceNotes,
        eq(fragranceNotes.noteId, notes.id)
      )
      .innerJoin(
        fragrances,
        and(
          eq(fragrances.id, fragranceNotes.fragranceId),
          eq(fragrances.status, "published")
        )
      )
      .innerJoin(
        noteFamilyMembers,
        eq(noteFamilyMembers.noteId, notes.id)
      )
      .innerJoin(
        noteFamilies,
        eq(noteFamilies.id, noteFamilyMembers.familyId)
      )
      .orderBy(asc(notes.name)),
    db
      .select({ name: noteFamilies.name })
      .from(noteFamilies)
      .orderBy(asc(noteFamilies.sortOrder)),
    db
      .select({ slug: notes.slug, alias: noteAliases.alias })
      .from(noteAliases)
      .innerJoin(notes, eq(noteAliases.noteId, notes.id)),
  ]);

  const aliasesBySlug = new Map<string, Set<string>>();
  for (const row of aliasRows) {
    const list = aliasesBySlug.get(row.slug) ?? new Set<string>();
    list.add(row.alias);
    aliasesBySlug.set(row.slug, list);
  }

  const bySlug = new Map<string, RecommendationOptionNote>();
  for (const row of noteRows) {
    if (!isFamily(row.family)) continue;
    const existing = bySlug.get(row.slug) ?? {
      slug: row.slug,
      name: row.name,
      families: [],
      aliases: [],
    };
    if (!existing.families.includes(row.family)) {
      existing.families.push(row.family);
    }
    bySlug.set(row.slug, existing);
  }

  // Notes are only offered when they can affect a published fragrance. Their
  // aliases are attached afterwards, sorted for a stable payload.
  for (const note of bySlug.values()) {
    note.aliases = [...(aliasesBySlug.get(note.slug) ?? [])].sort((a, b) =>
      a.localeCompare(b)
    );
  }

  const usedFamilies = familyRows
    .map((row) => row.name)
    .filter(isFamily);

  const prices = fragranceRows.map((row) => row.pricePhp);

  return {
    notes: [...bySlug.values()],
    families:
      usedFamilies.length > 0 ? [...new Set(usedFamilies)] : [...NOTE_FAMILIES],
    occasions: OCCASIONS.filter(
      (occasion): occasion is Occasion => occasion !== "All"
    ),
    fragranceCount: fragranceRows.length,
    priceMin: prices.length > 0 ? Math.min(...prices) : 0,
    priceMax: prices.length > 0 ? Math.max(...prices) : 0,
  };
}
