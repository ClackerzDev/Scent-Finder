import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { recommendationPreferencesSchema } from "../recommendations/input";
import { seedDatabase } from "../seed/seed-database";
import { buildAccountExport } from "./account-export";
import { writeUserFeedback } from "./feedback";
import { writeSavedPreferences } from "./preferences";
import { createUserSubmission } from "./submissions";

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

async function addAccount(id: string, email: string): Promise<void> {
  await db.insert(schema.users).values({
    id,
    name: `Name ${id}`,
    email,
    emailVerified: true,
    role: id.includes("admin") ? "admin" : "user",
  });
  await db.insert(schema.accounts).values({
    id: `account-${id}`,
    accountId: id,
    providerId: "credential",
    userId: id,
    password: `sentinel-password-hash-${id}`,
  });
  await db.insert(schema.sessions).values({
    id: `session-${id}`,
    token: `sentinel-session-token-${id}`,
    userId: id,
    expiresAt: new Date(Date.now() + 3_600_000),
  });
}

describe("account export DAL", () => {
  it("exports only the user's account metadata and canonical saved brief", async () => {
    await addAccount("export-user", "export@example.com");
    const preferences = recommendationPreferencesSchema.parse({
      loveNotes: ["bergamot"],
      avoidNotes: ["oud"],
      families: ["Fresh"],
      avoidFamilies: ["Oud"],
      requiredNotes: ["vanilla"],
      requiredFamilies: ["Floral"],
      occasions: ["Office"],
      season: "warm",
      budgetPhp: 15000,
      audience: "unisex",
      strictAudience: true,
      longevity: "long",
      sillage: "moderate",
    });
    const saved = await writeSavedPreferences(db, "export-user", preferences);
    expect(saved.ok).toBe(true);

    // A second account's rows must never leak into the export.
    await addAccount("other-user", "other@example.com");
    const otherSaved = await writeSavedPreferences(
      db,
      "other-user",
      recommendationPreferencesSchema.parse({ loveNotes: ["oud"] })
    );
    expect(otherSaved.ok).toBe(true);
    const otherFeedback = await writeUserFeedback(db, "other-user", "tom-ford-oud-wood", {
      wishlist: true,
      tried: false,
      owned: false,
      sentiment: "love",
    });
    expect(otherFeedback.ok).toBe(true);
    const otherSubmission = await createUserSubmission(db, "other-user", {
      name: "Other Suggestion",
      brandName: "Other House",
    });
    expect(otherSubmission.ok).toBe(true);

    const feedback = await writeUserFeedback(db, "export-user", "tom-ford-oud-wood", {
      wishlist: true,
      tried: true,
      owned: false,
      sentiment: "like",
    });
    expect(feedback.ok).toBe(true);
    const submission = await createUserSubmission(db, "export-user", {
      name: "Export Suggestion",
      brandName: "Export House",
      notesText: "  Warm amber and vanilla.  ",
    });
    expect(submission.ok).toBe(true);

    const exportedAt = new Date("2026-12-18T08:30:00.000Z");
    const payload = await buildAccountExport(db, "export-user", exportedAt);
    expect(payload).not.toBeNull();
    expect(payload!.exportedAt).toBe("2026-12-18T08:30:00.000Z");
    expect(payload!.account).toMatchObject({
      id: "export-user",
      email: "export@example.com",
      name: "Name export-user",
      emailVerified: true,
      role: "user",
    });
    expect(typeof payload!.account.createdAt).toBe("string");
    expect(typeof payload!.account.updatedAt).toBe("string");
    expect(payload!.savedBrief).toEqual({
      preferences,
      updatedAt: expect.any(String),
    });
    expect(payload!.feedback).toHaveLength(1);
    expect(payload!.feedback[0]).toMatchObject({
      slug: "tom-ford-oud-wood",
      name: "Oud Wood",
      brand: "Tom Ford",
      wishlist: true,
      tried: true,
      owned: false,
      sentiment: "like",
      updatedAt: expect.any(String),
    });
    expect(payload!.submissions).toHaveLength(1);
    expect(payload!.submissions[0]).toMatchObject({
      name: "Export Suggestion",
      brandName: "Export House",
      notesText: "Warm amber and vanilla.",
      status: "pending",
      reviewedAt: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(Object.keys(payload!.submissions[0]).sort()).toEqual(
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
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("Other Suggestion");
    expect(serialized).not.toContain("Other House");
    expect(serialized).not.toContain("other@example.com");
    expect(serialized).not.toContain("other-user");
    expect(Object.keys(payload!.account).sort()).toEqual(
      [
        "createdAt",
        "email",
        "emailVerified",
        "id",
        "name",
        "role",
        "updatedAt",
      ].sort()
    );

    expect(serialized).not.toContain("sentinel-password-hash");
    expect(serialized).not.toContain("sentinel-session-token");
    expect(serialized).not.toContain("account-export-user");
    expect(serialized).not.toContain("password");
    expect(serialized).not.toContain("token");
  });

  it("returns null for a missing account and a null brief when none is saved", async () => {
    expect(await buildAccountExport(db, "no-such-user")).toBeNull();

    await addAccount("export-no-brief", "nobrief@example.com");
    const payload = await buildAccountExport(db, "export-no-brief");
    expect(payload).not.toBeNull();
    expect(payload!.savedBrief).toBeNull();
    expect(payload!.feedback).toEqual([]);
    expect(payload!.submissions).toEqual([]);
    expect(payload!.account.email).toBe("nobrief@example.com");
  });

  it("keeps another user's feedback and suggestions out of the export", async () => {
    await addAccount("export-isolated", "isolated@example.com");
    const payload = await buildAccountExport(db, "export-isolated");
    expect(payload).not.toBeNull();
    expect(payload!.feedback).toEqual([]);
    expect(payload!.submissions).toEqual([]);
    expect(payload!.savedBrief).toBeNull();
  });
});
