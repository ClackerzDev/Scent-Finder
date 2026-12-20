import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { seedDatabase } from "../seed/seed-database";
import {
  readFeedbackRankingMap,
  readUserFeedback,
  removeUserFeedback,
  writeUserFeedback,
} from "./feedback";

const pg = new PGlite();
let db: PgliteDatabase<typeof schema>;
let seededFragranceId: number;
let seededBrandId: number;

const SLUG = "tom-ford-oud-wood";

beforeAll(async () => {
  await pg.waitReady;
  db = drizzle(pg, { schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
  await seedDatabase(db);
  const [row] = await db
    .select({ id: schema.fragrances.id, brandId: schema.fragrances.brandId })
    .from(schema.fragrances)
    .where(eq(schema.fragrances.slug, SLUG))
    .limit(1);
  if (!row) throw new Error("expected seeded Oud Wood");
  seededFragranceId = row.id;
  seededBrandId = row.brandId;
}, 120_000);

afterAll(async () => {
  await pg.close();
});

async function addUser(id: string): Promise<void> {
  await db.insert(schema.users).values({
    id,
    name: `Name ${id}`,
    email: `${id}@example.com`,
    emailVerified: true,
  });
}

describe("feedback DAL", () => {
  it("writes, updates, reads, and deletes feedback scoped to one user", async () => {
    await addUser("fb-user-a");
    await addUser("fb-user-b");

    const created = await writeUserFeedback(db, "fb-user-a", SLUG, {
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: "love",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.item).toMatchObject({
      fragranceId: seededFragranceId,
      slug: SLUG,
      name: "Oud Wood",
      brand: "Tom Ford",
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: "love",
      updatedAt: expect.any(String),
    });

    const updated = await writeUserFeedback(db, "fb-user-a", SLUG, {
      wishlist: false,
      tried: true,
      owned: true,
      sentiment: "dislike",
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.item).toMatchObject({
      wishlist: false,
      tried: true,
      owned: true,
      sentiment: "dislike",
    });

    const other = await writeUserFeedback(db, "fb-user-b", SLUG, {
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: null,
    });
    expect(other.ok).toBe(true);

    const listA = await readUserFeedback(db, "fb-user-a");
    expect(listA).toHaveLength(1);
    expect(listA[0]).toMatchObject({
      fragranceId: seededFragranceId,
      wishlist: false,
      tried: true,
      owned: true,
      sentiment: "dislike",
    });

    const listB = await readUserFeedback(db, "fb-user-b");
    expect(listB).toHaveLength(1);
    expect(listB[0]).toMatchObject({
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: null,
    });

    expect(await removeUserFeedback(db, "fb-user-a", SLUG)).toBe(true);
    expect(await removeUserFeedback(db, "fb-user-a", SLUG)).toBe(false);
    expect(await readUserFeedback(db, "fb-user-a")).toEqual([]);
    expect(await readUserFeedback(db, "fb-user-b")).toHaveLength(1);
  });

  it("rejects unknown, malformed, and unpublished fragrances on write", async () => {
    await addUser("fb-user-reject");
    const input = {
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: null,
    };

    expect(await writeUserFeedback(db, "fb-user-reject", "no-such-scent", input))
      .toEqual({ ok: false, code: "fragrance_not_found" });
    expect(
      await writeUserFeedback(db, "fb-user-reject", "Bad Slug!", input)
    ).toEqual({ ok: false, code: "fragrance_not_found" });

    await db
      .update(schema.fragrances)
      .set({ status: "draft" })
      .where(eq(schema.fragrances.id, seededFragranceId));
    try {
      expect(
        await writeUserFeedback(db, "fb-user-reject", SLUG, input)
      ).toEqual({ ok: false, code: "fragrance_not_found" });
    } finally {
      await db
        .update(schema.fragrances)
        .set({ status: "published" })
        .where(eq(schema.fragrances.id, seededFragranceId));
    }

    await expect(
      writeUserFeedback(db, "fb-user-reject", SLUG, {
        wishlist: false,
        tried: false,
        owned: false,
        sentiment: null,
      })
    ).rejects.toThrow("invalid feedback");
  });

  it("builds a ranking map keyed by fragrance id for only the requested user", async () => {
    await addUser("fb-map-a");
    await addUser("fb-map-b");
    await writeUserFeedback(db, "fb-map-a", SLUG, {
      wishlist: false,
      tried: true,
      owned: false,
      sentiment: "like",
    });
    await writeUserFeedback(db, "fb-map-b", SLUG, {
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: "dislike",
    });

    const mapA = await readFeedbackRankingMap(db, "fb-map-a");
    expect(mapA.size).toBe(1);
    expect(mapA.get(seededFragranceId)).toEqual({
      wishlist: false,
      tried: true,
      owned: false,
      sentiment: "like",
    });

    const mapB = await readFeedbackRankingMap(db, "fb-map-b");
    expect(mapB.get(seededFragranceId)).toEqual({
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: "dislike",
    });

    expect((await readFeedbackRankingMap(db, "fb-nobody")).size).toBe(0);
  });

  it("enforces the at-least-one-signal check in the database", async () => {
    await addUser("fb-check");
    await expect(
      db.insert(schema.userFragranceFeedback).values({
        userId: "fb-check",
        fragranceId: seededFragranceId,
        wishlist: false,
        tried: false,
        owned: false,
        sentiment: null,
      })
    ).rejects.toThrow();
  });

  it("cascades feedback when the user or the fragrance is deleted", async () => {
    await addUser("fb-cascade-user");
    const written = await writeUserFeedback(db, "fb-cascade-user", SLUG, {
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: null,
    });
    expect(written.ok).toBe(true);
    await db.delete(schema.users).where(eq(schema.users.id, "fb-cascade-user"));
    expect(await readUserFeedback(db, "fb-cascade-user")).toEqual([]);

    await addUser("fb-cascade-fragrance");
    const [temp] = await db
      .insert(schema.fragrances)
      .values({
        brandId: seededBrandId,
        slug: "fb-cascade-temp-scent",
        name: "Feedback Cascade Temp",
        concentration: "Eau de Parfum",
        audience: "unisex",
        pricePhp: 1000,
        priceUpdatedAt: "2026-12-18",
        season: "All season",
        longevity: "Moderate",
        sillage: "Moderate",
        description: "Temporary row used only to verify delete cascade behavior.",
        status: "published",
        catalogSource: "admin",
      })
      .returning({ id: schema.fragrances.id });
    if (!temp) throw new Error("failed to insert temp fragrance");

    const tempWritten = await writeUserFeedback(
      db,
      "fb-cascade-fragrance",
      "fb-cascade-temp-scent",
      { wishlist: true, tried: false, owned: false, sentiment: null }
    );
    expect(tempWritten.ok).toBe(true);

    await db.delete(schema.fragrances).where(eq(schema.fragrances.id, temp.id));
    const remaining = await db
      .select({ fragranceId: schema.userFragranceFeedback.fragranceId })
      .from(schema.userFragranceFeedback)
      .where(
        and(
          eq(schema.userFragranceFeedback.userId, "fb-cascade-fragrance"),
          eq(schema.userFragranceFeedback.fragranceId, temp.id)
        )
      );
    expect(remaining).toEqual([]);
  });
});
