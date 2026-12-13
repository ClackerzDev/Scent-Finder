import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  NOTE_FAMILIES,
  OCCASIONS,
  type Audience,
  type CatalogFragrance,
  type FragranceDetail,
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
  MatchFamily,
  MatchFragrance,
  MatchNote,
} from "../matching/types";

const OCCASION_SET = new Set<string>(
  OCCASIONS.filter((occasion) => occasion !== "All")
);
const FAMILY_SET = new Set<string>(NOTE_FAMILIES);
const LAYER_ORDER: Record<NoteLayer, number> = { top: 0, heart: 1, base: 2 };

const CATALOG_TAG = "catalog";

function toOccasions(names: string[]): Occasion[] {
  return names.filter((name): name is Occasion => OCCASION_SET.has(name));
}

function toFamilies(names: string[]): NoteFamily[] {
  return names.filter((name): name is NoteFamily => FAMILY_SET.has(name));
}

function uniqueNotes(
  rows: { name: string; layer: NoteLayer }[]
): string[] {
  const seen = new Set<string>();
  const sorted = [...rows].sort(
    (a, b) => LAYER_ORDER[a.layer] - LAYER_ORDER[b.layer]
  );
  const result: string[] = [];
  for (const row of sorted) {
    const key = row.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(row.name);
  }
  return result;
}

function buildSearchText(
  fragrance: { name: string; brand: string; concentration: string },
  noteNames: string[],
  noteAliasesByName: Map<string, string[]>
): string {
  const extras = noteNames.flatMap(
    (name) => noteAliasesByName.get(name.toLowerCase()) ?? []
  );
  return [
    fragrance.name,
    fragrance.brand,
    fragrance.concentration,
    ...noteNames,
    ...extras,
  ]
    .join(" ")
    .toLowerCase();
}

/**
 * The finder payload. Cached under the `catalog` tag; seeding or editing the
 * catalog is an out-of-band job, so `max` is appropriate. `revalidateTag` after
 * a seed if the process stays alive.
 */
export async function listCatalog(): Promise<CatalogFragrance[]> {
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
    })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(eq(fragrances.status, "published"))
    .orderBy(asc(fragrances.id));

  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [familyRows, noteRows, tagRows, aliasRows] = await Promise.all([
    db
      .select({
        fragranceId: fragranceFamilies.fragranceId,
        name: noteFamilies.name,
        weight: fragranceFamilies.weight,
      })
      .from(fragranceFamilies)
      .innerJoin(noteFamilies, eq(fragranceFamilies.familyId, noteFamilies.id))
      .where(inArray(fragranceFamilies.fragranceId, ids))
      .orderBy(
        desc(fragranceFamilies.weight),
        asc(noteFamilies.sortOrder)
      ),
    db
      .select({
        fragranceId: fragranceNotes.fragranceId,
        name: notes.name,
        layer: fragranceNotes.layer,
      })
      .from(fragranceNotes)
      .innerJoin(notes, eq(fragranceNotes.noteId, notes.id))
      .where(inArray(fragranceNotes.fragranceId, ids))
      .orderBy(desc(fragranceNotes.strength), asc(notes.name)),
    db
      .select({
        fragranceId: fragranceTags.fragranceId,
        name: tags.name,
        sortOrder: fragranceTags.sortOrder,
      })
      .from(fragranceTags)
      .innerJoin(tags, eq(fragranceTags.tagId, tags.id))
      .where(
        and(inArray(fragranceTags.fragranceId, ids), eq(tags.kind, "occasion"))
      )
      .orderBy(asc(fragranceTags.sortOrder)),
    db
      .select({ name: notes.name, alias: noteAliases.alias })
      .from(noteAliases)
      .innerJoin(notes, eq(noteAliases.noteId, notes.id)),
  ]);

  const familiesByFragrance = new Map<number, string[]>();
  for (const row of familyRows) {
    const list = familiesByFragrance.get(row.fragranceId) ?? [];
    list.push(row.name);
    familiesByFragrance.set(row.fragranceId, list);
  }

  const notesByFragrance = new Map<
    number,
    { name: string; layer: NoteLayer }[]
  >();
  for (const row of noteRows) {
    const list = notesByFragrance.get(row.fragranceId) ?? [];
    list.push({ name: row.name, layer: row.layer });
    notesByFragrance.set(row.fragranceId, list);
  }

  const tagsByFragrance = new Map<number, string[]>();
  for (const row of tagRows) {
    const list = tagsByFragrance.get(row.fragranceId) ?? [];
    list.push(row.name);
    tagsByFragrance.set(row.fragranceId, list);
  }

  const aliasesByName = new Map<string, string[]>();
  for (const row of aliasRows) {
    const key = row.name.toLowerCase();
    const list = aliasesByName.get(key) ?? [];
    list.push(row.alias);
    aliasesByName.set(key, list);
  }

  return rows.map((row) => {
    const allNotes = uniqueNotes(notesByFragrance.get(row.id) ?? []);
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      brand: row.brand,
      concentration: row.concentration,
      audience: row.audience as Audience,
      pricePhp: row.pricePhp,
      priceUpdatedAt: row.priceUpdatedAt,
      occasions: toOccasions(tagsByFragrance.get(row.id) ?? []),
      families: toFamilies(familiesByFragrance.get(row.id) ?? []),
      noteCount: allNotes.length,
      allNotes,
      searchText: buildSearchText(row, allNotes, aliasesByName),
      description: row.description,
    };
  });
}

/** Detail payload, resolved by slug or numeric id (legacy URLs). */
export async function getFragrance(
  identifier: string
): Promise<FragranceDetail | null> {
  "use cache";
  cacheLife("max");
  cacheTag(CATALOG_TAG);

  const db = await getDb();
  const numericId = /^\d+$/.test(identifier) ? Number(identifier) : null;

  const [row] = await db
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
    .where(
      and(
        eq(fragrances.status, "published"),
        numericId === null
          ? eq(fragrances.slug, identifier)
          : eq(fragrances.id, numericId)
      )
    )
    .limit(1);

  if (!row) return null;

  const [familyRows, noteRows, tagRows, aliasRows] = await Promise.all([
    db
      .select({ name: noteFamilies.name })
      .from(fragranceFamilies)
      .innerJoin(noteFamilies, eq(fragranceFamilies.familyId, noteFamilies.id))
      .where(eq(fragranceFamilies.fragranceId, row.id))
      .orderBy(desc(fragranceFamilies.weight), asc(noteFamilies.sortOrder)),
    db
      .select({
        name: notes.name,
        layer: fragranceNotes.layer,
        strength: fragranceNotes.strength,
        isDominant: fragranceNotes.isDominant,
      })
      .from(fragranceNotes)
      .innerJoin(notes, eq(fragranceNotes.noteId, notes.id))
      .where(eq(fragranceNotes.fragranceId, row.id))
      .orderBy(desc(fragranceNotes.strength), asc(notes.name)),
    db
      .select({ name: tags.name })
      .from(fragranceTags)
      .innerJoin(tags, eq(fragranceTags.tagId, tags.id))
      .where(
        and(eq(fragranceTags.fragranceId, row.id), eq(tags.kind, "occasion"))
      )
      .orderBy(asc(fragranceTags.sortOrder)),
    db
      .select({ name: notes.name, alias: noteAliases.alias })
      .from(noteAliases)
      .innerJoin(notes, eq(noteAliases.noteId, notes.id)),
  ]);

  const allNotes = uniqueNotes(noteRows);
  const aliasesByName = new Map<string, string[]>();
  for (const alias of aliasRows) {
    const key = alias.name.toLowerCase();
    const list = aliasesByName.get(key) ?? [];
    list.push(alias.alias);
    aliasesByName.set(key, list);
  }

  const layered: Record<NoteLayer, string[]> = { top: [], heart: [], base: [] };
  for (const note of noteRows) {
    layered[note.layer].push(note.name);
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    concentration: row.concentration,
    audience: row.audience as Audience,
    pricePhp: row.pricePhp,
    priceUpdatedAt: row.priceUpdatedAt,
    occasions: toOccasions(tagRows.map((tag) => tag.name)),
    families: toFamilies(familyRows.map((family) => family.name)),
    noteCount: allNotes.length,
    allNotes,
    searchText: buildSearchText(row, allNotes, aliasesByName),
    description: row.description,
    season: row.season,
    seasonCode: row.seasonCode,
    longevity: row.longevity,
    longevityLevel: row.longevityLevel,
    sillage: row.sillage,
    sillageLevel: row.sillageLevel,
    notes: layered,
    dominantNotes: noteRows
      .filter((note) => note.isDominant)
      .map((note) => note.name),
  };
}

/**
 * The quiz payload. The quiz scores note strength, per-note families, aliases,
 * and dominant flags, so it needs a richer row than the finder grid DTO.
 * Cached under the same `catalog` tag as the finder.
 */
export async function listMatchCatalog(): Promise<MatchFragrance[]> {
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
      season: fragrances.season,
      longevity: fragrances.longevity,
      sillage: fragrances.sillage,
    })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(eq(fragrances.status, "published"))
    .orderBy(asc(fragrances.id));

  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);

  const [familyRows, noteRows, tagRows, noteFamilyRows, aliasRows] =
    await Promise.all([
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
          noteId: fragranceNotes.noteId,
          slug: notes.slug,
          name: notes.name,
          layer: fragranceNotes.layer,
          strength: fragranceNotes.strength,
          isDominant: fragranceNotes.isDominant,
        })
        .from(fragranceNotes)
        .innerJoin(notes, eq(fragranceNotes.noteId, notes.id))
        .where(inArray(fragranceNotes.fragranceId, ids))
        .orderBy(desc(fragranceNotes.strength), asc(notes.name)),
      db
        .select({
          fragranceId: fragranceTags.fragranceId,
          name: tags.name,
        })
        .from(fragranceTags)
        .innerJoin(tags, eq(fragranceTags.tagId, tags.id))
        .where(
          and(
            inArray(fragranceTags.fragranceId, ids),
            eq(tags.kind, "occasion")
          )
        )
        .orderBy(asc(fragranceTags.sortOrder)),
      db
        .select({
          noteId: noteFamilyMembers.noteId,
          name: noteFamilies.name,
        })
        .from(noteFamilyMembers)
        .innerJoin(
          noteFamilies,
          eq(noteFamilyMembers.familyId, noteFamilies.id)
        )
        .orderBy(asc(noteFamilies.sortOrder)),
      db
        .select({ noteId: noteAliases.noteId, alias: noteAliases.alias })
        .from(noteAliases)
        .orderBy(asc(noteAliases.alias)),
    ]);

  const familiesByFragrance = new Map<number, MatchFamily[]>();
  for (const row of familyRows) {
    if (!FAMILY_SET.has(row.name)) continue;
    const list = familiesByFragrance.get(row.fragranceId) ?? [];
    list.push({ name: row.name as NoteFamily, weight: row.weight });
    familiesByFragrance.set(row.fragranceId, list);
  }

  const familiesByNoteId = new Map<number, NoteFamily[]>();
  for (const row of noteFamilyRows) {
    if (!FAMILY_SET.has(row.name)) continue;
    const list = familiesByNoteId.get(row.noteId) ?? [];
    list.push(row.name as NoteFamily);
    familiesByNoteId.set(row.noteId, list);
  }

  const aliasesByNoteId = new Map<number, string[]>();
  for (const row of aliasRows) {
    const list = aliasesByNoteId.get(row.noteId) ?? [];
    list.push(row.alias);
    aliasesByNoteId.set(row.noteId, list);
  }

  const notesByFragrance = new Map<number, MatchNote[]>();
  const seenNotesByFragrance = new Map<number, Map<string, MatchNote>>();

  for (const row of noteRows) {
    const seen = seenNotesByFragrance.get(row.fragranceId) ?? new Map();
    const note: MatchNote = {
      slug: row.slug,
      name: row.name,
      layer: row.layer as NoteLayer,
      strength: row.strength,
      isDominant: row.isDominant,
      families: familiesByNoteId.get(row.noteId) ?? [],
      aliases: aliasesByNoteId.get(row.noteId) ?? [],
    };

    const existing = seen.get(row.slug);
    if (!existing || note.strength > existing.strength) {
      seen.set(row.slug, note);
      const list = notesByFragrance.get(row.fragranceId) ?? [];
      const index = list.findIndex((item) => item.slug === row.slug);
      if (index === -1) list.push(note);
      else list[index] = note;
      notesByFragrance.set(row.fragranceId, list);
    }
    seenNotesByFragrance.set(row.fragranceId, seen);
  }

  const tagsByFragrance = new Map<number, string[]>();
  for (const row of tagRows) {
    const list = tagsByFragrance.get(row.fragranceId) ?? [];
    list.push(row.name);
    tagsByFragrance.set(row.fragranceId, list);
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
    season: row.season,
    longevity: row.longevity,
    sillage: row.sillage,
    occasions: toOccasions(tagsByFragrance.get(row.id) ?? []),
    families: familiesByFragrance.get(row.id) ?? [],
    notes: notesByFragrance.get(row.id) ?? [],
  }));
}
