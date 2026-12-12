import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { asc, count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { seedDatabase } from "./seed-database";

const pg = new PGlite();
let db: PgliteDatabase<typeof schema>;

beforeAll(async () => {
  await pg.waitReady;
  db = drizzle(pg, { schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
}, 120_000);

afterAll(async () => {
  await pg.close();
});

async function fragranceId(slug: string): Promise<number> {
  const [row] = await db
    .select({ id: schema.fragrances.id })
    .from(schema.fragrances)
    .where(eq(schema.fragrances.slug, slug));
  if (!row) throw new Error(`missing fragrance ${slug}`);
  return row.id;
}

describe("seedDatabase", () => {
  it("writes the whole catalog", async () => {
    const result = await seedDatabase(db);
    expect(result).toEqual({ brands: 21, notes: 77, fragrances: 25 });

    const [total] = await db
      .select({ value: count() })
      .from(schema.fragrances);
    expect(Number(total.value)).toBe(25);
  }, 120_000);

  it("is idempotent", async () => {
    const [before] = await db
      .select({ value: count() })
      .from(schema.fragranceNotes);

    await seedDatabase(db);

    const [after] = await db
      .select({ value: count() })
      .from(schema.fragranceNotes);
    const [fragrances] = await db
      .select({ value: count() })
      .from(schema.fragrances);

    expect(Number(after.value)).toBe(Number(before.value));
    expect(Number(fragrances.value)).toBe(25);
  }, 120_000);

  it("keeps the primary occasion first", async () => {
    const id = await fragranceId("ysl-y-eau-de-parfum");
    const rows = await db
      .select({ name: schema.tags.name })
      .from(schema.fragranceTags)
      .innerJoin(schema.tags, eq(schema.fragranceTags.tagId, schema.tags.id))
      .where(eq(schema.fragranceTags.fragranceId, id))
      .orderBy(asc(schema.fragranceTags.sortOrder));

    expect(rows.map((row) => row.name)).toEqual(["Daily", "Office"]);
  });

  it("keeps the curated family order", async () => {
    const id = await fragranceId("amouage-interlude-man");
    const rows = await db
      .select({ name: schema.noteFamilies.name })
      .from(schema.fragranceFamilies)
      .innerJoin(
        schema.noteFamilies,
        eq(schema.fragranceFamilies.familyId, schema.noteFamilies.id)
      )
      .where(eq(schema.fragranceFamilies.fragranceId, id))
      .orderBy(
        asc(schema.fragranceFamilies.weight),
        asc(schema.noteFamilies.sortOrder)
      );

    expect(rows.map((row) => row.name)).toEqual([
      "Warm/Sweet",
      "Oud",
      "Woody/Musky",
    ]);
  });

  it("writes layered note links", async () => {
    const id = await fragranceId("tom-ford-oud-wood");
    const rows = await db
      .select({ name: schema.notes.name, layer: schema.fragranceNotes.layer })
      .from(schema.fragranceNotes)
      .innerJoin(schema.notes, eq(schema.fragranceNotes.noteId, schema.notes.id))
      .where(eq(schema.fragranceNotes.fragranceId, id));

    expect(rows).toHaveLength(5);
    expect(rows.filter((row) => row.layer === "top")).toHaveLength(1);
    expect(rows.filter((row) => row.layer === "heart")).toHaveLength(2);
    expect(rows.filter((row) => row.layer === "base")).toHaveLength(2);
  });
});
