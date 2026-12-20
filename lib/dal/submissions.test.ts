import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import {
  createUserSubmission,
  readUserSubmissions,
} from "./submissions";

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

async function addUser(id: string): Promise<void> {
  await db.insert(schema.users).values({
    id,
    name: `Name ${id}`,
    email: `${id}@example.com`,
    emailVerified: true,
  });
}

describe("submissions DAL", () => {
  it("creates a trimmed pending suggestion and lists only the owner's rows", async () => {
    await addUser("sub-user-a");
    await addUser("sub-user-b");

    const created = await createUserSubmission(db, "sub-user-a", {
      name: "  Néroli Amara  ",
      brandName: "  Maison Example  ",
      notesText: "  Bright orange blossom.  ",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.item).toMatchObject({
      name: "Néroli Amara",
      brandName: "Maison Example",
      notesText: "Bright orange blossom.",
      status: "pending",
      reviewedAt: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(Object.keys(created.item).sort()).toEqual(
      [
        "brandName",
        "createdAt",
        "id",
        "name",
        "notesText",
        "reviewedAt",
        "status",
        "updatedAt",
      ].sort()
    );

    const blankNotes = await createUserSubmission(db, "sub-user-a", {
      name: "Second Scent",
      brandName: "House Two",
      notesText: "   ",
    });
    expect(blankNotes.ok).toBe(true);
    if (!blankNotes.ok) return;
    expect(blankNotes.item.notesText).toBeNull();

    await createUserSubmission(db, "sub-user-b", {
      name: "Other Scent",
      brandName: "Other House",
    });

    const listA = await readUserSubmissions(db, "sub-user-a");
    expect(listA).toHaveLength(2);
    expect(listA.map((item) => item.name)).toEqual([
      "Second Scent",
      "Néroli Amara",
    ]);
    const listB = await readUserSubmissions(db, "sub-user-b");
    expect(listB).toHaveLength(1);
    expect(listB[0]?.name).toBe("Other Scent");
    expect(await readUserSubmissions(db, "sub-nobody")).toEqual([]);
  });

  it("blocks duplicate pending suggestions case-insensitively and allows them after review", async () => {
    await addUser("sub-dup");

    const first = await createUserSubmission(db, "sub-dup", {
      name: "Neroli Amara",
      brandName: "Maison Example",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const duplicate = await createUserSubmission(db, "sub-dup", {
      name: "  NEROLI AMARA ",
      brandName: "maison example",
    });
    expect(duplicate).toMatchObject({
      ok: false,
      code: "duplicate_pending",
    });

    const differentBrand = await createUserSubmission(db, "sub-dup", {
      name: "Neroli Amara",
      brandName: "Another House",
    });
    expect(differentBrand.ok).toBe(true);

    await db
      .update(schema.fragranceSubmissions)
      .set({ status: "approved", updatedAt: new Date() })
      .where(eq(schema.fragranceSubmissions.id, first.item.id));

    const afterReview = await createUserSubmission(db, "sub-dup", {
      name: "Neroli Amara",
      brandName: "Maison Example",
    });
    expect(afterReview.ok).toBe(true);
  });

  it("caps pending suggestions per account at five", async () => {
    await addUser("sub-cap");
    const ids: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      const result = await createUserSubmission(db, "sub-cap", {
        name: `Cap Scent ${index + 1}`,
        brandName: "Cap House",
      });
      expect(result.ok).toBe(true);
      if (result.ok) ids.push(result.item.id);
    }

    const sixth = await createUserSubmission(db, "sub-cap", {
      name: "Cap Scent 6",
      brandName: "Cap House",
    });
    expect(sixth).toMatchObject({ ok: false, code: "pending_limit" });

    await db
      .update(schema.fragranceSubmissions)
      .set({ status: "rejected", updatedAt: new Date() })
      .where(eq(schema.fragranceSubmissions.id, ids[0]!));

    const afterReview = await createUserSubmission(db, "sub-cap", {
      name: "Cap Scent 6",
      brandName: "Cap House",
    });
    expect(afterReview.ok).toBe(true);
  });

  it("returns account_not_found for a missing account and cascades on user delete", async () => {
    const missing = await createUserSubmission(db, "sub-missing", {
      name: "Orphan Scent",
      brandName: "Orphan House",
    });
    expect(missing).toMatchObject({ ok: false, code: "account_not_found" });

    await addUser("sub-cascade");
    const created = await createUserSubmission(db, "sub-cascade", {
      name: "Cascade Scent",
      brandName: "Cascade House",
    });
    expect(created.ok).toBe(true);

    await db.delete(schema.users).where(eq(schema.users.id, "sub-cascade"));
    expect(await readUserSubmissions(db, "sub-cascade")).toEqual([]);
    const [row] = await db
      .select({ value: count() })
      .from(schema.fragranceSubmissions)
      .where(eq(schema.fragranceSubmissions.userId, "sub-cascade"));
    expect(Number(row?.value ?? 0)).toBe(0);
  });
});
