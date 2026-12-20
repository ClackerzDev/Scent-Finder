import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { getDb } from "../db/client";
import { brands, fragrances, userFragranceFeedback } from "../db/schema";
import {
  fragranceFeedbackInputSchema,
  type FeedbackRankingInput,
  type FragranceFeedbackInput,
  type FragranceFeedbackItem,
} from "../feedback/types";

/**
 * Personal fragrance feedback DAL.
 *
 * Every read, write, and delete is scoped by the server-verified session user
 * id. Callers never pass a user id from the browser. Rows can only be attached
 * to published catalog fragrances; archived or unknown slugs are rejected on
 * write, while existing rows stay readable/deletable for export and cleanup.
 */

export type WriteFeedbackResult =
  | { ok: true; item: FragranceFeedbackItem }
  | { ok: false; code: "fragrance_not_found" };

export async function readUserFeedback(
  db: Database,
  userId: string
): Promise<FragranceFeedbackItem[]> {
  const rows = await db
    .select({
      fragranceId: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      brand: brands.name,
      wishlist: userFragranceFeedback.wishlist,
      tried: userFragranceFeedback.tried,
      owned: userFragranceFeedback.owned,
      sentiment: userFragranceFeedback.sentiment,
      updatedAt: userFragranceFeedback.updatedAt,
    })
    .from(userFragranceFeedback)
    .innerJoin(
      fragrances,
      eq(userFragranceFeedback.fragranceId, fragrances.id)
    )
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(eq(userFragranceFeedback.userId, userId))
    .orderBy(desc(userFragranceFeedback.updatedAt), asc(fragrances.name));

  return rows.map((row) => ({
    fragranceId: row.fragranceId,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    wishlist: row.wishlist,
    tried: row.tried,
    owned: row.owned,
    sentiment: row.sentiment,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function readFeedbackRankingMap(
  db: Database,
  userId: string
): Promise<Map<number, FeedbackRankingInput>> {
  const rows = await db
    .select({
      fragranceId: userFragranceFeedback.fragranceId,
      wishlist: userFragranceFeedback.wishlist,
      tried: userFragranceFeedback.tried,
      owned: userFragranceFeedback.owned,
      sentiment: userFragranceFeedback.sentiment,
    })
    .from(userFragranceFeedback)
    .where(eq(userFragranceFeedback.userId, userId));

  const map = new Map<number, FeedbackRankingInput>();
  for (const row of rows) {
    map.set(row.fragranceId, {
      wishlist: row.wishlist,
      tried: row.tried,
      owned: row.owned,
      sentiment: row.sentiment,
    });
  }
  return map;
}

export async function writeUserFeedback(
  db: Database,
  userId: string,
  slug: string,
  input: FragranceFeedbackInput
): Promise<WriteFeedbackResult> {
  const parsed = fragranceFeedbackInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("writeUserFeedback received invalid feedback.");
  }
  const canonical = parsed.data;

  const [fragrance] = await db
    .select({
      id: fragrances.id,
      slug: fragrances.slug,
      name: fragrances.name,
      brand: brands.name,
    })
    .from(fragrances)
    .innerJoin(brands, eq(fragrances.brandId, brands.id))
    .where(and(eq(fragrances.slug, slug), eq(fragrances.status, "published")))
    .limit(1);

  if (!fragrance) {
    return { ok: false, code: "fragrance_not_found" };
  }

  const now = new Date();
  const [saved] = await db
    .insert(userFragranceFeedback)
    .values({
      userId,
      fragranceId: fragrance.id,
      wishlist: canonical.wishlist,
      tried: canonical.tried,
      owned: canonical.owned,
      sentiment: canonical.sentiment,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        userFragranceFeedback.userId,
        userFragranceFeedback.fragranceId,
      ],
      set: {
        wishlist: canonical.wishlist,
        tried: canonical.tried,
        owned: canonical.owned,
        sentiment: canonical.sentiment,
        updatedAt: now,
      },
    })
    .returning({ updatedAt: userFragranceFeedback.updatedAt });

  return {
    ok: true,
    item: {
      fragranceId: fragrance.id,
      slug: fragrance.slug,
      name: fragrance.name,
      brand: fragrance.brand,
      wishlist: canonical.wishlist,
      tried: canonical.tried,
      owned: canonical.owned,
      sentiment: canonical.sentiment,
      updatedAt: (saved?.updatedAt ?? now).toISOString(),
    },
  };
}

export async function removeUserFeedback(
  db: Database,
  userId: string,
  slug: string
): Promise<boolean> {
  const [fragrance] = await db
    .select({ id: fragrances.id })
    .from(fragrances)
    .where(eq(fragrances.slug, slug))
    .limit(1);

  if (!fragrance) return false;

  const removed = await db
    .delete(userFragranceFeedback)
    .where(
      and(
        eq(userFragranceFeedback.userId, userId),
        eq(userFragranceFeedback.fragranceId, fragrance.id)
      )
    )
    .returning({ fragranceId: userFragranceFeedback.fragranceId });

  return removed.length > 0;
}

export async function getUserFeedback(
  userId: string
): Promise<FragranceFeedbackItem[]> {
  const db = await getDb();
  return readUserFeedback(db, userId);
}

export async function saveUserFeedback(
  userId: string,
  slug: string,
  input: FragranceFeedbackInput
): Promise<WriteFeedbackResult> {
  const db = await getDb();
  return writeUserFeedback(db, userId, slug, input);
}

export async function deleteUserFeedback(
  userId: string,
  slug: string
): Promise<boolean> {
  const db = await getDb();
  return removeUserFeedback(db, userId, slug);
}

export async function getFeedbackRankingMap(
  userId: string
): Promise<Map<number, FeedbackRankingInput>> {
  const db = await getDb();
  return readFeedbackRankingMap(db, userId);
}
