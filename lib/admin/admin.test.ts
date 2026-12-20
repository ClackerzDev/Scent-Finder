import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { asc, count, eq, ne } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOTE_FAMILIES, OCCASIONS } from "../catalog/types";
import * as schema from "../db/schema";
import { recommendationPreferencesSchema } from "../recommendations/input";
import { seedDatabase } from "../seed/seed-database";
import { writeSavedPreferences } from "../dal/preferences";
import type { AdminFragranceInput } from "./schema";
import type { AdminCatalogOptions } from "./types";
import {
  createAdminFragrance,
  getAdminCatalogOptions,
  getAdminFragrance,
  listAdminFragrances,
  updateAdminFragrance,
} from "./fragrances-dal";
import {
  applyAdminUserAction,
  deleteUserAsAdmin,
  getAdminOverview,
  listAdminUsers,
} from "./users-dal";

const pg = new PGlite();
let db: PgliteDatabase<typeof schema>;
let options: AdminCatalogOptions;
let seededFragranceId: number;
let seededFragranceSlug: string;

const actor = { id: "admin-actor", email: "admin-actor@example.com" };

beforeAll(async () => {
  await pg.waitReady;
  db = drizzle(pg, { schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
  await seedDatabase(db);
  await addUser(actor.id, { email: actor.email, role: "admin" });
  options = await getAdminCatalogOptions(db);
  const [first] = await db
    .select({ id: schema.fragrances.id, slug: schema.fragrances.slug })
    .from(schema.fragrances)
    .where(eq(schema.fragrances.catalogSource, "seed"))
    .orderBy(asc(schema.fragrances.id))
    .limit(1);
  if (!first) throw new Error("expected a seeded fragrance");
  seededFragranceId = first.id;
  seededFragranceSlug = first.slug;
}, 120_000);

afterAll(async () => {
  await pg.close();
});

function makeInput(
  overrides: Partial<AdminFragranceInput> & { slug: string }
): AdminFragranceInput {
  const notes = options.notes;
  const brand = options.brands[0];
  if (!brand || notes.length < 3) {
    throw new Error("seed options are incomplete");
  }
  return {
    name: "Test Scent",
    brandSlug: brand.slug,
    newBrandName: null,
    concentration: "Eau de Parfum",
    audience: "unisex",
    pricePhp: 4200,
    priceUpdatedAt: "2026-12-18",
    status: "published",
    seasonCode: "all",
    longevity: "Moderate (6–8 h)",
    longevityLevel: 2,
    sillage: "Moderate",
    sillageLevel: 3,
    description: "An original admin test description long enough to pass.",
    occasions: ["Daily"],
    families: [{ family: "Fresh", weight: 4 }],
    notes: [
      { noteSlug: notes[0]!.slug, layer: "top", strength: 4, dominant: true },
      {
        noteSlug: notes[1]!.slug,
        layer: "heart",
        strength: 3,
        dominant: false,
      },
      { noteSlug: notes[2]!.slug, layer: "base", strength: 3, dominant: false },
    ],
    ...overrides,
  };
}

async function addUser(
  id: string,
  overrides: Partial<typeof schema.users.$inferInsert> = {}
): Promise<{ id: string; email: string }> {
  const email = overrides.email ?? `${id}@example.com`;
  await db.insert(schema.users).values({
    id,
    name: id,
    email,
    emailVerified: true,
    ...overrides,
  });
  return { id, email };
}

async function isolateActiveAdmin(adminId: string): Promise<void> {
  await db
    .update(schema.users)
    .set({ role: "user" })
    .where(ne(schema.users.id, adminId));
  await db
    .update(schema.users)
    .set({
      role: "admin",
      banned: false,
      banReason: null,
      bannedAt: null,
      emailVerified: true,
    })
    .where(eq(schema.users.id, adminId));
}

async function activeSessionCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(schema.sessions)
    .where(eq(schema.sessions.userId, userId));
  return Number(row?.value ?? 0);
}

describe("admin catalog DAL", () => {
  it("reads catalog options, paginated list rows, and full fragrance details", async () => {
    expect(options.families).toEqual([...NOTE_FAMILIES]);
    expect(options.occasions).toEqual(OCCASIONS.filter((item) => item !== "All"));

    const page = await listAdminFragrances(db);
    expect(page.total).toBe(25);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBe(20);
    expect(page.pageCount).toBe(2);
    expect(page.items).toHaveLength(20);
    expect(page.items.every((item) => item.catalogSource === "seed")).toBe(true);

    const secondPage = await listAdminFragrances(db, { page: 2 });
    expect(secondPage.page).toBe(2);
    expect(secondPage.items).toHaveLength(5);

    const clamped = await listAdminFragrances(db, { page: 99 });
    expect(clamped.page).toBe(2);

    const search = await listAdminFragrances(db, { q: "oud wood" });
    expect(search.items.some((item) => item.slug === "tom-ford-oud-wood")).toBe(
      true
    );

    const record = await getAdminFragrance(db, seededFragranceId);
    expect(record).not.toBeNull();
    expect(record!.slug).toBe(seededFragranceSlug);
    expect(record!.notes.length).toBeGreaterThanOrEqual(3);
    expect(record!.families.length).toBeGreaterThan(0);
    expect(record!.occasions.length).toBeGreaterThan(0);
    expect(await getAdminFragrance(db, 999_999)).toBeNull();
  });

  it("creates an admin-owned fragrance with a new brand, writes audit, and survives db:seed", async () => {
    const input = makeInput({
      slug: "admin-test-amber",
      name: "Amber Test",
      brandSlug: null,
      newBrandName: "Maison Éclat Test",
      status: "draft",
      seasonCode: "warm",
      families: [
        { family: "Warm/Sweet", weight: 5 },
        { family: "Woody/Musky", weight: 2 },
      ],
      occasions: ["Daily", "Office"],
    });

    const result = await createAdminFragrance(db, actor, input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.slug).toBe("admin-test-amber");

    const record = await getAdminFragrance(db, result.id);
    expect(record).not.toBeNull();
    expect(record).toMatchObject({
      slug: "admin-test-amber",
      name: "Amber Test",
      brandSlug: "maison-eclat-test",
      brandName: "Maison Éclat Test",
      status: "draft",
      catalogSource: "admin",
      seasonCode: "warm",
      season: "Warm weather",
      occasions: ["Daily", "Office"],
      pricePhp: 4200,
      priceUpdatedAt: "2026-12-18",
    });
    expect(record!.families).toEqual([
      { family: "Warm/Sweet", weight: 5 },
      { family: "Woody/Musky", weight: 2 },
    ]);
    expect(record!.notes).toHaveLength(3);
    expect(record!.notes.filter((note) => note.dominant)).toHaveLength(1);
    expect(record!.notes.map((note) => note.layer)).toEqual([
      "top",
      "heart",
      "base",
    ]);

    const [audit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, String(result.id)));
    expect(audit).toMatchObject({
      action: "catalog.create",
      entityType: "fragrance",
      actorEmail: actor.email,
      actorUserId: actor.id,
    });
    expect(audit?.metadata).toMatchObject({
      slug: "admin-test-amber",
      status: "draft",
      catalogSource: "admin",
    });

    const refreshedOptions = await getAdminCatalogOptions(db);
    expect(
      refreshedOptions.brands.some(
        (brand) => brand.slug === "maison-eclat-test"
      )
    ).toBe(true);

    await seedDatabase(db);
    const afterSeed = await getAdminFragrance(db, result.id);
    expect(afterSeed?.name).toBe("Amber Test");
    expect(afterSeed?.catalogSource).toBe("admin");
  });

  it("reuses an existing brand and returns clean conflict/reference errors", async () => {
    const brandCountBefore = (await getAdminCatalogOptions(db)).brands.length;
    const existing = await createAdminFragrance(
      db,
      actor,
      makeInput({ slug: "admin-test-existing-brand" })
    );
    expect(existing.ok).toBe(true);
    if (existing.ok) {
      const record = await getAdminFragrance(db, existing.id);
      expect(record?.brandSlug).toBe(options.brands[0]!.slug);
    }
    expect((await getAdminCatalogOptions(db)).brands.length).toBe(
      brandCountBefore
    );

    const duplicateSlug = await createAdminFragrance(
      db,
      actor,
      makeInput({ slug: "admin-test-existing-brand" })
    );
    expect(duplicateSlug).toMatchObject({ ok: false, code: "slug_taken" });

    const brandExists = await createAdminFragrance(
      db,
      actor,
      makeInput({
        slug: "admin-test-brand-collision",
        brandSlug: null,
        newBrandName: options.brands[0]!.name.toUpperCase(),
      })
    );
    expect(brandExists).toMatchObject({ ok: false, code: "brand_exists" });
    if (!brandExists.ok) {
      expect(brandExists.issues?.[0]?.path).toBe("newBrandName");
    }

    const invalidBrand = await createAdminFragrance(
      db,
      actor,
      makeInput({
        slug: "admin-test-invalid-brand",
        brandSlug: null,
        newBrandName: "!!!",
      })
    );
    expect(invalidBrand).toMatchObject({
      ok: false,
      code: "invalid_brand_name",
    });

    const unknownBrand = await createAdminFragrance(
      db,
      actor,
      makeInput({
        slug: "admin-test-unknown-brand",
        brandSlug: "definitely-not-a-brand",
      })
    );
    expect(unknownBrand).toMatchObject({ ok: false, code: "unknown_brand" });

    const unknownNote = await createAdminFragrance(
      db,
      actor,
      makeInput({
        slug: "admin-test-unknown-note",
        notes: [
          {
            noteSlug: "ghost-note",
            layer: "top",
            strength: 4,
            dominant: true,
          },
          {
            noteSlug: options.notes[0]!.slug,
            layer: "heart",
            strength: 3,
            dominant: false,
          },
          {
            noteSlug: options.notes[1]!.slug,
            layer: "base",
            strength: 3,
            dominant: false,
          },
        ],
      })
    );
    expect(unknownNote).toMatchObject({
      ok: false,
      code: "unknown_references",
    });
    if (!unknownNote.ok) {
      expect(unknownNote.issues?.some((issue) => issue.path === "notes")).toBe(
        true
      );
    }

    const [row] = await db
      .select({ value: count() })
      .from(schema.fragrances)
      .where(eq(schema.fragrances.slug, "admin-test-unknown-note"));
    expect(Number(row?.value ?? 0)).toBe(0);
  });

  it("edits a seed-owned row, rebuilds its children, marks it admin-owned, and protects it from reseeding", async () => {
    const before = await getAdminFragrance(db, seededFragranceId);
    expect(before?.catalogSource).toBe("seed");

    const input = makeInput({
      slug: before!.slug,
      name: "Updated Seed Name",
      brandSlug: before!.brandSlug,
      description: "Updated original description for the seed entry.",
      status: "archived",
      seasonCode: "cool",
      longevity: "Long-lasting (8–10 h)",
      longevityLevel: 3,
      sillage: "Strong",
      sillageLevel: 4,
      occasions: ["Formal"],
      families: [{ family: "Oud", weight: 5 }],
      notes: [
        {
          noteSlug: options.notes[5]!.slug,
          layer: "top",
          strength: 5,
          dominant: true,
        },
        {
          noteSlug: options.notes[6]!.slug,
          layer: "heart",
          strength: 2,
          dominant: false,
        },
        {
          noteSlug: options.notes[7]!.slug,
          layer: "base",
          strength: 4,
          dominant: false,
        },
      ],
    });

    const result = await updateAdminFragrance(db, actor, seededFragranceId, input);
    expect(result).toEqual({
      ok: true,
      id: seededFragranceId,
      slug: before!.slug,
    });

    const updated = await getAdminFragrance(db, seededFragranceId);
    expect(updated).toMatchObject({
      name: "Updated Seed Name",
      catalogSource: "admin",
      status: "archived",
      seasonCode: "cool",
      season: "Cool weather",
      occasions: ["Formal"],
      sillage: "Strong",
      sillageLevel: 4,
    });
    expect(updated!.families).toEqual([{ family: "Oud", weight: 5 }]);
    expect(updated!.notes).toHaveLength(3);
    expect(updated!.notes.map((note) => note.noteSlug)).toEqual([
      options.notes[5]!.slug,
      options.notes[6]!.slug,
      options.notes[7]!.slug,
    ]);

    const [audit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.action, "catalog.update"))
      .orderBy(asc(schema.adminAuditLog.id));
    expect(audit).toMatchObject({
      entityType: "fragrance",
      entityId: String(seededFragranceId),
      actorEmail: actor.email,
    });
    expect(audit?.metadata).toMatchObject({
      slug: before!.slug,
      status: "archived",
      catalogSource: "admin",
      previousCatalogSource: "seed",
    });

    await seedDatabase(db);
    const afterSeed = await getAdminFragrance(db, seededFragranceId);
    expect(afterSeed?.name).toBe("Updated Seed Name");
    expect(afterSeed?.catalogSource).toBe("admin");

    const missing = await updateAdminFragrance(
      db,
      actor,
      999_999,
      makeInput({ slug: "does-not-matter" })
    );
    expect(missing).toMatchObject({ ok: false, code: "not_found" });

    const [adminRow] = await db
      .select({ id: schema.fragrances.id })
      .from(schema.fragrances)
      .where(eq(schema.fragrances.slug, "admin-test-amber"))
      .limit(1);
    expect(adminRow).toBeDefined();
    const conflict = await updateAdminFragrance(
      db,
      actor,
      adminRow!.id,
      makeInput({ slug: before!.slug, brandSlug: before!.brandSlug })
    );
    expect(conflict).toMatchObject({ ok: false, code: "slug_taken" });
  });

  it("filters admin catalog lists by source, status, and search", async () => {
    const adminOnly = await listAdminFragrances(db, {
      source: "admin",
      pageSize: 100,
    });
    expect(adminOnly.items.every((item) => item.catalogSource === "admin")).toBe(
      true
    );
    expect(adminOnly.items.some((item) => item.slug === "admin-test-amber")).toBe(
      true
    );
    expect(adminOnly.items.some((item) => item.slug === seededFragranceSlug)).toBe(
      true
    );

    const drafts = await listAdminFragrances(db, { status: "draft" });
    expect(drafts.items.every((item) => item.status === "draft")).toBe(true);
    expect(drafts.items.some((item) => item.slug === "admin-test-amber")).toBe(
      true
    );

    const search = await listAdminFragrances(db, {
      q: "Amber",
      source: "admin",
      status: "draft",
    });
    expect(search.items.map((item) => item.slug)).toContain("admin-test-amber");
  });
});

describe("admin users DAL", () => {
  it("lists users without exposing saved-brief contents and builds overview counts", async () => {
    const alpha = await addUser("list-user-a", {
      name: "List Alpha",
      email: "list-alpha@example.com",
    });
    await addUser("list-user-b", {
      name: "List Beta",
      email: "list-beta@example.com",
      emailVerified: false,
    });
    await writeSavedPreferences(
      db,
      alpha.id,
      recommendationPreferencesSchema.parse({ loveNotes: ["oud"] })
    );

    const page = await listAdminUsers(db, { q: "list-alpha" });
    expect(page.items.map((item) => item.id)).toEqual([alpha.id]);
    expect(page.items[0]?.briefUpdatedAt).toBeTruthy();
    expect(page.items[0]).not.toHaveProperty("preferences");
    expect(JSON.stringify(page.items[0])).not.toContain("loveNotes");
    expect(JSON.stringify(page.items[0])).not.toContain("oud");

    const byName = await listAdminUsers(db, { q: "List Beta" });
    expect(byName.items.map((item) => item.id)).toEqual(["list-user-b"]);
    expect(byName.items[0]?.briefUpdatedAt).toBeNull();

    const overview = await getAdminOverview(db);
    expect(overview.counts.users).toBeGreaterThanOrEqual(2);
    expect(overview.counts.verifiedUsers).toBeGreaterThanOrEqual(1);
    expect(overview.recentUsers.some((user) => user.id === "list-user-b")).toBe(
      true
    );
    expect(overview.recentUsers[0]).toHaveProperty("email");
    expect(overview.recentUsers[0]).not.toHaveProperty("preferences");
  });

  it("promotes only verified, unbanned users and records one audit row per real change", async () => {
    const admin = await addUser("promo-admin");
    await isolateActiveAdmin(admin.id);
    const target = await addUser("promo-target");
    const unverified = await addUser("promo-unverified", {
      emailVerified: false,
    });
    const banned = await addUser("promo-banned", {
      banned: true,
      bannedAt: new Date(),
      banReason: "previous",
    });

    expect(await activeSessionCount(admin.id)).toBe(0);

    const tooEarly = await applyAdminUserAction(db, admin, unverified.id, {
      action: "promote",
    });
    expect(tooEarly).toMatchObject({ ok: false, code: "not_eligible" });

    const stillBanned = await applyAdminUserAction(db, admin, banned.id, {
      action: "promote",
    });
    expect(stillBanned).toMatchObject({ ok: false, code: "not_eligible" });

    const promoted = await applyAdminUserAction(db, admin, target.id, {
      action: "promote",
    });
    expect(promoted).toEqual({ ok: true, changed: true });

    const [row] = await db
      .select({ role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(row?.role).toBe("admin");

    const auditRows = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, target.id));
    const promoteRows = auditRows.filter(
      (entry) => entry.action === "user.promote"
    );
    expect(promoteRows).toHaveLength(1);
    expect(promoteRows[0]).toMatchObject({
      actorEmail: admin.email,
      actorUserId: admin.id,
      entityType: "user",
      summary: `Promoted ${target.email} to admin.`,
    });
    expect(promoteRows[0]?.metadata).toEqual({ from: "user", to: "admin" });

    const second = await applyAdminUserAction(db, admin, target.id, {
      action: "promote",
    });
    expect(second).toEqual({ ok: true, changed: false });
    const afterSecond = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, target.id));
    expect(
      afterSecond.filter((entry) => entry.action === "user.promote")
    ).toHaveLength(1);
  });

  it("bans and unbans with session revocation, audit metadata, and last-admin/self guards", async () => {
    const admin = await addUser("ban-admin");
    await isolateActiveAdmin(admin.id);
    const target = await addUser("ban-target", { role: "admin" });
    await db.insert(schema.sessions).values({
      id: "ban-session",
      token: "ban-session-token",
      userId: target.id,
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    expect(await activeSessionCount(target.id)).toBe(1);

    const selfBan = await applyAdminUserAction(db, admin, admin.id, {
      action: "ban",
      reason: "no",
    });
    expect(selfBan).toMatchObject({ ok: false, code: "self_forbidden" });

    const banned = await applyAdminUserAction(db, admin, target.id, {
      action: "ban",
      reason: "  Spam  ",
    });
    expect(banned).toEqual({ ok: true, changed: true });

    const [bannedRow] = await db
      .select({
        banned: schema.users.banned,
        banReason: schema.users.banReason,
        bannedAt: schema.users.bannedAt,
        role: schema.users.role,
      })
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(bannedRow?.banned).toBe(true);
    expect(bannedRow?.banReason).toBe("Spam");
    expect(bannedRow?.bannedAt).toBeInstanceOf(Date);
    expect(bannedRow?.role).toBe("admin");
    expect(await activeSessionCount(target.id)).toBe(0);

    const [banAudit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, target.id));
    expect(banAudit).toMatchObject({
      action: "user.ban",
      actorEmail: admin.email,
      summary: `Banned ${target.email}.`,
    });
    expect(banAudit?.metadata).toEqual({ reason: "Spam" });

    const bannedAgain = await applyAdminUserAction(db, admin, target.id, {
      action: "ban",
    });
    expect(bannedAgain).toEqual({ ok: true, changed: false });

    // A non-admin caller cannot remove the only remaining active admin.
    const lastBan = await applyAdminUserAction(db, target, admin.id, {
      action: "ban",
      reason: "nope",
    });
    expect(lastBan).toMatchObject({ ok: false, code: "last_admin" });

    const unbanned = await applyAdminUserAction(db, admin, target.id, {
      action: "unban",
    });
    expect(unbanned).toEqual({ ok: true, changed: true });
    const [unbannedRow] = await db
      .select({
        banned: schema.users.banned,
        banReason: schema.users.banReason,
        bannedAt: schema.users.bannedAt,
      })
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(unbannedRow).toEqual({
      banned: false,
      banReason: null,
      bannedAt: null,
    });

    const unbanRows = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, target.id));
    expect(unbanRows.some((entry) => entry.action === "user.unban")).toBe(true);

    const unbanAgain = await applyAdminUserAction(db, admin, target.id, {
      action: "unban",
    });
    expect(unbanAgain).toEqual({ ok: true, changed: false });
  });

  it("demotes safely and allows self-demotion only while another active admin remains", async () => {
    const admin = await addUser("demote-admin");
    await isolateActiveAdmin(admin.id);
    const target = await addUser("demote-target", { role: "admin" });

    const demoted = await applyAdminUserAction(db, admin, target.id, {
      action: "demote",
    });
    expect(demoted).toEqual({ ok: true, changed: true });
    const [targetRow] = await db
      .select({ role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(targetRow?.role).toBe("user");

    const [demoteAudit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, target.id));
    expect(demoteAudit).toMatchObject({
      action: "user.demote",
      actorEmail: admin.email,
    });
    expect(demoteAudit?.metadata).toEqual({ from: "admin", to: "user" });

    const demoteAgain = await applyAdminUserAction(db, admin, target.id, {
      action: "demote",
    });
    expect(demoteAgain).toEqual({ ok: true, changed: false });

    const lastSelfDemote = await applyAdminUserAction(db, admin, admin.id, {
      action: "demote",
    });
    expect(lastSelfDemote).toMatchObject({ ok: false, code: "last_admin" });

    const lastDemote = await applyAdminUserAction(db, target, admin.id, {
      action: "demote",
    });
    expect(lastDemote).toMatchObject({ ok: false, code: "last_admin" });

    const [stillAdmin] = await db
      .select({ role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, admin.id));
    expect(stillAdmin?.role).toBe("admin");

    await addUser("demote-second", { role: "admin" });
    const selfDemote = await applyAdminUserAction(db, admin, admin.id, {
      action: "demote",
    });
    expect(selfDemote).toEqual({ ok: true, changed: true });
    const [demotedSelf] = await db
      .select({ role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, admin.id));
    expect(demotedSelf?.role).toBe("user");
  });

  it("deletes accounts with cascaded rows, audits, and refuses self/last-admin deletion", async () => {
    const admin = await addUser("del-admin");
    await isolateActiveAdmin(admin.id);
    const target = await addUser("del-target");
    await db.insert(schema.sessions).values({
      id: "del-session",
      token: "del-session-token",
      userId: target.id,
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    await db.insert(schema.accounts).values({
      id: "del-account",
      accountId: target.id,
      providerId: "credential",
      userId: target.id,
      password: "not-a-real-hash",
    });
    await db.insert(schema.userPreferences).values({ userId: target.id });

    const selfDelete = await deleteUserAsAdmin(db, admin, admin.id);
    expect(selfDelete).toMatchObject({ ok: false, code: "self_forbidden" });

    const deleted = await deleteUserAsAdmin(db, admin, target.id);
    expect(deleted).toEqual({ ok: true, changed: true });

    const [gone] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.id, target.id));
    expect(gone).toBeUndefined();
    expect(await activeSessionCount(target.id)).toBe(0);

    const [accounts] = await db
      .select({ value: count() })
      .from(schema.accounts)
      .where(eq(schema.accounts.userId, target.id));
    const [prefs] = await db
      .select({ value: count() })
      .from(schema.userPreferences)
      .where(eq(schema.userPreferences.userId, target.id));
    expect(Number(accounts?.value ?? 0)).toBe(0);
    expect(Number(prefs?.value ?? 0)).toBe(0);

    const [deleteAudit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, target.id));
    expect(deleteAudit).toMatchObject({
      action: "user.delete",
      actorEmail: admin.email,
      entityType: "user",
      entityId: target.id,
      summary: `Deleted user ${target.email}.`,
    });

    // Only one active admin left: another admin cannot be deleted by a
    // non-admin caller, and deleting a second active admin is allowed.
    const secondAdmin = await addUser("del-second-admin", { role: "admin" });
    const bystander = await addUser("del-bystander");
    const allowed = await deleteUserAsAdmin(db, admin, secondAdmin.id);
    expect(allowed).toEqual({ ok: true, changed: true });

    const lastAdminTarget = await addUser("del-last-admin", {
      role: "admin",
    });
    await isolateActiveAdmin(lastAdminTarget.id);
    const lastDelete = await deleteUserAsAdmin(
      db,
      bystander,
      lastAdminTarget.id
    );
    expect(lastDelete).toMatchObject({ ok: false, code: "last_admin" });
    const missing = await deleteUserAsAdmin(db, bystander, "no-such-user");
    expect(missing).toMatchObject({ ok: false, code: "not_found" });
  });
});
