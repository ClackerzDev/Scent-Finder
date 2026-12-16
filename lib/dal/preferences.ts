import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { NOTE_FAMILIES, OCCASIONS, type NoteFamily, type Occasion } from "../catalog/types";
import type { Database } from "../db/client";
import { getDb } from "../db/client";
import {
  noteFamilies,
  notes,
  tags,
  userFamilyPreferences,
  userNotePreferences,
  userPreferences,
  userTagPreferences,
} from "../db/schema";
import type { SavedPreferences } from "../preferences/account";
import { recommendationPreferencesSchema } from "../recommendations/input";
import type { RecommendationPreferences } from "../recommendations/types";

/**
 * Saved preference briefs.
 *
 * One brief per user, stored relationally and reconstructed in the canonical
 * `RecommendationPreferences` shape. Every read, write, and delete is scoped by
 * the verified session's `userId`; callers must never pass a user id from the
 * browser.
 */

export type { SavedPreferences };

export interface PreferenceLookupErrors {
  unknownNotes: string[];
  unknownFamilies: string[];
  unknownOccasions: string[];
}

export type SavePreferencesResult =
  | { ok: true; saved: SavedPreferences }
  | ({ ok: false } & PreferenceLookupErrors);

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function compareSelection<T extends string>(
  order: readonly T[],
  values: T[]
): T[] {
  const rank = new Map(order.map((value, index) => [value, index]));
  return [...values].sort(
    (left, right) =>
      (rank.get(left) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(right) ?? Number.MAX_SAFE_INTEGER) ||
      left.localeCompare(right)
  );
}

const FAMILY_ORDER: readonly NoteFamily[] = NOTE_FAMILIES;
const OCCASION_ORDER: readonly Occasion[] = OCCASIONS.filter(
  (occasion): occasion is Occasion => occasion !== "All"
);

export async function readSavedPreferences(
  db: Database,
  userId: string
): Promise<SavedPreferences | null> {
  const [row] = await db
    .select({
      season: userPreferences.season,
      budgetPhp: userPreferences.budgetPhp,
      audience: userPreferences.audience,
      strictAudience: userPreferences.strictAudience,
      longevity: userPreferences.longevity,
      sillage: userPreferences.sillage,
      updatedAt: userPreferences.updatedAt,
    })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);

  if (!row) return null;

  const [noteRows, familyRows, occasionRows] = await Promise.all([
    db
      .select({
        slug: notes.slug,
        sentiment: userNotePreferences.sentiment,
      })
      .from(userNotePreferences)
      .innerJoin(notes, eq(userNotePreferences.noteId, notes.id))
      .where(eq(userNotePreferences.userId, userId)),
    db
      .select({
        name: noteFamilies.name,
        sentiment: userFamilyPreferences.sentiment,
      })
      .from(userFamilyPreferences)
      .innerJoin(
        noteFamilies,
        eq(userFamilyPreferences.familyId, noteFamilies.id)
      )
      .where(eq(userFamilyPreferences.userId, userId)),
    db
      .select({ name: tags.name })
      .from(userTagPreferences)
      .innerJoin(tags, eq(userTagPreferences.tagId, tags.id))
      .where(
        and(
          eq(userTagPreferences.userId, userId),
          eq(tags.kind, "occasion")
        )
      ),
  ]);

  const noteBuckets: Record<
    "love" | "like" | "avoid" | "required",
    string[]
  > = { love: [], like: [], avoid: [], required: [] };
  for (const note of noteRows) {
    noteBuckets[note.sentiment].push(note.slug);
  }

  const familyBuckets: Record<"love" | "avoid" | "required", NoteFamily[]> = {
    love: [],
    avoid: [],
    required: [],
  };
  for (const family of familyRows) {
    if (FAMILY_ORDER.includes(family.name as NoteFamily)) {
      familyBuckets[family.sentiment].push(family.name as NoteFamily);
    }
  }

  const occasions = occasionRows
    .map((occasion) => occasion.name)
    .filter((name): name is Occasion =>
      OCCASION_ORDER.includes(name as Occasion)
    );

  const parsed = recommendationPreferencesSchema.safeParse({
    loveNotes: noteBuckets.love.sort((a, b) => a.localeCompare(b)),
    likeNotes: noteBuckets.like.sort((a, b) => a.localeCompare(b)),
    avoidNotes: noteBuckets.avoid.sort((a, b) => a.localeCompare(b)),
    requiredNotes: noteBuckets.required.sort((a, b) => a.localeCompare(b)),
    families: compareSelection(FAMILY_ORDER, familyBuckets.love),
    avoidFamilies: compareSelection(FAMILY_ORDER, familyBuckets.avoid),
    requiredFamilies: compareSelection(FAMILY_ORDER, familyBuckets.required),
    occasions: compareSelection(OCCASION_ORDER, occasions),
    season: row.season,
    budgetPhp: row.budgetPhp ?? undefined,
    audience: row.audience,
    strictAudience: row.strictAudience,
    longevity: row.longevity,
    sillage: row.sillage,
  });

  if (!parsed.success) {
    // The database can only gain invalid values through an application bug or
    // out-of-band edit. Treat it as unavailable rather than serving a broken
    // brief to the form.
    return null;
  }

  return {
    preferences: parsed.data,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function writeSavedPreferences(
  db: Database,
  userId: string,
  preferences: RecommendationPreferences
): Promise<SavePreferencesResult> {
  const parsed = recommendationPreferencesSchema.safeParse(preferences);
  if (!parsed.success) {
    throw new Error("writeSavedPreferences received invalid preferences.");
  }
  const canonical = parsed.data;

  const allNoteSlugs = unique([
    ...canonical.loveNotes,
    ...canonical.likeNotes,
    ...canonical.avoidNotes,
    ...canonical.requiredNotes,
  ]);
  const allFamilies = unique([
    ...canonical.families,
    ...canonical.avoidFamilies,
    ...canonical.requiredFamilies,
  ]);

  const [noteRows, familyRows, tagRows] = await Promise.all([
    allNoteSlugs.length > 0
      ? db
          .select({ id: notes.id, slug: notes.slug })
          .from(notes)
          .where(inArray(notes.slug, allNoteSlugs))
      : Promise.resolve([]),
    allFamilies.length > 0
      ? db
          .select({ id: noteFamilies.id, name: noteFamilies.name })
          .from(noteFamilies)
          .where(inArray(noteFamilies.name, allFamilies))
      : Promise.resolve([]),
    canonical.occasions.length > 0
      ? db
          .select({ id: tags.id, name: tags.name })
          .from(tags)
          .where(
            and(
              eq(tags.kind, "occasion"),
              inArray(tags.name, canonical.occasions)
            )
          )
      : Promise.resolve([]),
  ]);

  const noteIdBySlug = new Map(noteRows.map((row) => [row.slug, row.id]));
  const familyIdByName = new Map(
    familyRows.map((row) => [row.name, row.id])
  );
  const tagIdByName = new Map(tagRows.map((row) => [row.name, row.id]));

  const unknownNotes = allNoteSlugs.filter((slug) => !noteIdBySlug.has(slug));
  const unknownFamilies = allFamilies.filter(
    (family) => !familyIdByName.has(family)
  );
  const unknownOccasions = canonical.occasions.filter(
    (occasion) => !tagIdByName.has(occasion)
  );

  if (
    unknownNotes.length > 0 ||
    unknownFamilies.length > 0 ||
    unknownOccasions.length > 0
  ) {
    return {
      ok: false,
      unknownNotes,
      unknownFamilies,
      unknownOccasions,
    };
  }

  const notePreferenceRows: {
    userId: string;
    noteId: number;
    sentiment: "love" | "like" | "avoid" | "required";
  }[] = [
    ...canonical.loveNotes.map((slug) => ({
      userId,
      noteId: noteIdBySlug.get(slug)!,
      sentiment: "love" as const,
    })),
    ...canonical.likeNotes.map((slug) => ({
      userId,
      noteId: noteIdBySlug.get(slug)!,
      sentiment: "like" as const,
    })),
    ...canonical.avoidNotes.map((slug) => ({
      userId,
      noteId: noteIdBySlug.get(slug)!,
      sentiment: "avoid" as const,
    })),
    ...canonical.requiredNotes.map((slug) => ({
      userId,
      noteId: noteIdBySlug.get(slug)!,
      sentiment: "required" as const,
    })),
  ];

  const familyPreferenceRows: {
    userId: string;
    familyId: number;
    sentiment: "love" | "avoid" | "required";
  }[] = [
    ...canonical.families.map((family) => ({
      userId,
      familyId: familyIdByName.get(family)!,
      sentiment: "love" as const,
    })),
    ...canonical.avoidFamilies.map((family) => ({
      userId,
      familyId: familyIdByName.get(family)!,
      sentiment: "avoid" as const,
    })),
    ...canonical.requiredFamilies.map((family) => ({
      userId,
      familyId: familyIdByName.get(family)!,
      sentiment: "required" as const,
    })),
  ];

  const tagPreferenceRows = canonical.occasions.map((occasion) => ({
    userId,
    tagId: tagIdByName.get(occasion)!,
  }));

  const updatedAt = new Date();

  await db.transaction(async (tx) => {
    await tx
      .insert(userPreferences)
      .values({
        userId,
        season: canonical.season,
        budgetPhp: canonical.budgetPhp ?? null,
        audience: canonical.audience,
        strictAudience: canonical.strictAudience,
        longevity: canonical.longevity,
        sillage: canonical.sillage,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          season: canonical.season,
          budgetPhp: canonical.budgetPhp ?? null,
          audience: canonical.audience,
          strictAudience: canonical.strictAudience,
          longevity: canonical.longevity,
          sillage: canonical.sillage,
          updatedAt,
        },
      });

    await tx
      .delete(userNotePreferences)
      .where(eq(userNotePreferences.userId, userId));
    await tx
      .delete(userFamilyPreferences)
      .where(eq(userFamilyPreferences.userId, userId));
    await tx
      .delete(userTagPreferences)
      .where(eq(userTagPreferences.userId, userId));

    if (notePreferenceRows.length > 0) {
      await tx.insert(userNotePreferences).values(notePreferenceRows);
    }
    if (familyPreferenceRows.length > 0) {
      await tx.insert(userFamilyPreferences).values(familyPreferenceRows);
    }
    if (tagPreferenceRows.length > 0) {
      await tx.insert(userTagPreferences).values(tagPreferenceRows);
    }
  });

  return {
    ok: true,
    saved: {
      preferences: canonical,
      updatedAt: updatedAt.toISOString(),
    },
  };
}

export async function removeSavedPreferences(
  db: Database,
  userId: string
): Promise<void> {
  // Child tables reference user_preferences.user_id with ON DELETE CASCADE.
  await db
    .delete(userPreferences)
    .where(eq(userPreferences.userId, userId));
}

export async function getSavedPreferences(
  userId: string
): Promise<SavedPreferences | null> {
  const db = await getDb();
  return readSavedPreferences(db, userId);
}

export async function saveUserPreferences(
  userId: string,
  preferences: RecommendationPreferences
): Promise<SavePreferencesResult> {
  const db = await getDb();
  return writeSavedPreferences(db, userId, preferences);
}

export async function deleteUserPreferences(userId: string): Promise<void> {
  const db = await getDb();
  await removeSavedPreferences(db, userId);
}
