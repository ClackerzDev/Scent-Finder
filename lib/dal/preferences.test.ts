import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { recommendationPreferencesSchema } from "../recommendations/input";
import { preferencesEqual } from "../recommendations/compare";
import { seedDatabase } from "../seed/seed-database";
import {
  readSavedPreferences,
  removeSavedPreferences,
  writeSavedPreferences,
} from "./preferences";

const pg = new PGlite();
let db: PgliteDatabase<typeof schema>;

beforeAll(async () => {
  await pg.waitReady;
  db = drizzle(pg, { schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
  await seedDatabase(db);
}, 120_000);

afterAll(async () => {
  await pg.close();
});

async function createUser(id: string, email: string): Promise<void> {
  await db.insert(schema.users).values({
    id,
    name: id,
    email,
  });
}

const firstBrief = recommendationPreferencesSchema.parse({
  loveNotes: ["vanilla", "bergamot"],
  likeNotes: ["musk"],
  avoidNotes: ["oud"],
  requiredNotes: [],
  families: ["Warm/Sweet", "Fresh"],
  avoidFamilies: ["Oud"],
  requiredFamilies: [],
  occasions: ["Office", "Daily"],
  season: "warm",
  budgetPhp: 15000,
  audience: "unisex",
  strictAudience: true,
  longevity: "long",
  sillage: "moderate",
});

const secondBrief = recommendationPreferencesSchema.parse({
  loveNotes: ["oud"],
  avoidNotes: ["vanilla"],
  families: ["Oud"],
  season: "cool",
  audience: "masculine",
});

describe("saved preference DAL", () => {
  it("migrates the Phase 3 tables and stores one brief per user", async () => {
    await createUser("user-a", "a@example.com");
    await createUser("user-b", "b@example.com");

    const saved = await writeSavedPreferences(db, "user-a", firstBrief);
    expect(saved.ok).toBe(true);

    const read = await readSavedPreferences(db, "user-a");
    expect(read).not.toBeNull();
    expect(read?.updatedAt).toBeTruthy();
    expect(preferencesEqual(read!.preferences, firstBrief)).toBe(true);
    // Reconstructed canonically: sorted note slugs, catalog-ordered families
    // and occasions, not the insertion order typed into the form.
    expect(read!.preferences.loveNotes).toEqual(["bergamot", "vanilla"]);
    expect(read!.preferences.families).toEqual(["Fresh", "Warm/Sweet"]);
    expect(read!.preferences.occasions).toEqual(["Daily", "Office"]);
    expect(read!.preferences.budgetPhp).toBe(15000);
    expect(read!.preferences.strictAudience).toBe(true);
  }, 60_000);

  it("scopes every read and write to the given user", async () => {
    const other = await writeSavedPreferences(db, "user-b", secondBrief);
    expect(other.ok).toBe(true);

    const a = await readSavedPreferences(db, "user-a");
    const b = await readSavedPreferences(db, "user-b");
    expect(a!.preferences.loveNotes).toEqual(["bergamot", "vanilla"]);
    expect(b!.preferences.loveNotes).toEqual(["oud"]);

    // Overwriting B must not touch A.
    await writeSavedPreferences(db, "user-b", {
      ...secondBrief,
      loveNotes: ["musk"],
      avoidNotes: [],
    });
    const aAgain = await readSavedPreferences(db, "user-a");
    expect(preferencesEqual(aAgain!.preferences, firstBrief)).toBe(true);
    const bAgain = await readSavedPreferences(db, "user-b");
    expect(bAgain!.preferences.loveNotes).toEqual(["musk"]);
  }, 60_000);

  it("returns null for a user with no saved brief and after deletion", async () => {
    await createUser("user-empty", "empty@example.com");
    expect(await readSavedPreferences(db, "user-empty")).toBeNull();
    // Deleting a missing brief is a no-op.
    await removeSavedPreferences(db, "user-empty");
    expect(await readSavedPreferences(db, "user-empty")).toBeNull();

    await writeSavedPreferences(db, "user-empty", secondBrief);
    await removeSavedPreferences(db, "user-empty");
    expect(await readSavedPreferences(db, "user-empty")).toBeNull();

    const [remaining] = await db
      .select({ value: count() })
      .from(schema.userNotePreferences)
      .where(eq(schema.userNotePreferences.userId, "user-empty"));
    expect(Number(remaining.value)).toBe(0);
  }, 60_000);

  it("replaces the previous brief instead of merging selections", async () => {
    await writeSavedPreferences(db, "user-b", firstBrief);
    await writeSavedPreferences(db, "user-b", {
      ...firstBrief,
      loveNotes: ["musk"],
      likeNotes: [],
      avoidNotes: ["oud"],
      requiredNotes: [],
      families: [],
      avoidFamilies: [],
      requiredFamilies: [],
      occasions: [],
    });

    const read = await readSavedPreferences(db, "user-b");
    expect(read!.preferences.loveNotes).toEqual(["musk"]);
    expect(read!.preferences.likeNotes).toEqual([]);
    expect(read!.preferences.families).toEqual([]);
    expect(read!.preferences.occasions).toEqual([]);
    expect(read!.preferences.avoidNotes).toEqual(["oud"]);
  }, 60_000);

  it("rejects unknown catalog selections without writing anything", async () => {
    const result = await writeSavedPreferences(db, "user-b", {
      ...firstBrief,
      loveNotes: ["not-a-real-note"],
      families: ["Floral"],
      avoidFamilies: ["Oud"],
      occasions: ["Daily"],
    });
    expect(result).toEqual({
      ok: false,
      unknownNotes: ["not-a-real-note"],
      unknownFamilies: [],
      unknownOccasions: [],
    });

    // The previous valid brief is untouched.
    const read = await readSavedPreferences(db, "user-b");
    expect(read!.preferences.loveNotes).toEqual(["musk"]);
  }, 60_000);

  it("saves and reads an empty brief with defaults and no budget", async () => {
    await createUser("user-default", "default@example.com");
    const empty = recommendationPreferencesSchema.parse({});
    const result = await writeSavedPreferences(db, "user-default", empty);
    expect(result.ok).toBe(true);
    const read = await readSavedPreferences(db, "user-default");
    expect(read!.preferences).toEqual(empty);
    expect(read!.preferences.budgetPhp).toBeUndefined();
  }, 60_000);

  it("cascades saved brief rows when a user is deleted", async () => {
    await createUser("user-cascade", "cascade@example.com");
    await writeSavedPreferences(db, "user-cascade", firstBrief);

    await db.delete(schema.users).where(eq(schema.users.id, "user-cascade"));

    const [prefs] = await db
      .select({ value: count() })
      .from(schema.userPreferences)
      .where(eq(schema.userPreferences.userId, "user-cascade"));
    const [notes] = await db
      .select({ value: count() })
      .from(schema.userNotePreferences)
      .where(eq(schema.userNotePreferences.userId, "user-cascade"));
    const [families] = await db
      .select({ value: count() })
      .from(schema.userFamilyPreferences)
      .where(eq(schema.userFamilyPreferences.userId, "user-cascade"));
    const [occasionRows] = await db
      .select({ value: count() })
      .from(schema.userTagPreferences)
      .where(eq(schema.userTagPreferences.userId, "user-cascade"));

    expect(Number(prefs.value)).toBe(0);
    expect(Number(notes.value)).toBe(0);
    expect(Number(families.value)).toBe(0);
    expect(Number(occasionRows.value)).toBe(0);
  }, 60_000);

  it("rejects a family that is no longer present in the catalog", async () => {
    await createUser("user-stale", "stale@example.com");
    await db
      .delete(schema.noteFamilies)
      .where(eq(schema.noteFamilies.name, "Fresh"));

    const result = await writeSavedPreferences(db, "user-stale", {
      ...secondBrief,
      loveNotes: [],
      avoidNotes: [],
      families: ["Oud", "Fresh"],
    });
    expect(result).toEqual({
      ok: false,
      unknownNotes: [],
      unknownFamilies: ["Fresh"],
      unknownOccasions: [],
    });
    expect(await readSavedPreferences(db, "user-stale")).toBeNull();
  }, 60_000);
});
