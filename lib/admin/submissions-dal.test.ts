import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUserSubmission } from "../dal/submissions";
import * as schema from "../db/schema";
import {
  ADMIN_SUBMISSION_PAGE_SIZE,
  applyAdminSubmissionAction,
  getAdminSubmission,
  getAdminSubmissionCounts,
  listAdminSubmissions,
} from "./submissions-dal";

const pg = new PGlite();
let db: PgliteDatabase<typeof schema>;

const actor = { id: "admin-reviewer", email: "reviewer@example.com" };

beforeAll(async () => {
  await pg.waitReady;
  db = drizzle(pg, { schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
  await addUser(actor.id, { email: actor.email, role: "admin" });
  await addUser("sub-member", { email: "member@example.com", name: "Member One" });
  await addUser("sub-member-2", {
    email: "member2@example.com",
    name: "Member Two",
  });
}, 120_000);

afterAll(async () => {
  await pg.close();
});

async function addUser(
  id: string,
  overrides: Partial<typeof schema.users.$inferInsert> = {}
): Promise<void> {
  await db.insert(schema.users).values({
    id,
    name: `Name ${id}`,
    email: `${id}@example.com`,
    emailVerified: true,
    ...overrides,
  });
}

async function submit(
  userId: string,
  name: string,
  brandName: string,
  notesText?: string
): Promise<number> {
  const result = await createUserSubmission(db, userId, {
    name,
    brandName,
    notesText,
  });
  if (!result.ok) {
    throw new Error(`expected submission to be created: ${result.code}`);
  }
  return result.item.id;
}

describe("admin submissions DAL", () => {
  it("lists pending by default and filters by status, search, and page", async () => {
    const pendingIds = [
      await submit("sub-member", "Amber Oud", "House One", "Smoky resin."),
      await submit("sub-member-2", "Citrus Bloom", "House Two"),
      await submit("sub-member", "Moss Garden", "House Three", "Green and wet."),
    ];
    const approvedId = await submit(
      "sub-member",
      "Approved Scent",
      "House Four"
    );
    await applyAdminSubmissionAction(db, actor, approvedId, {
      action: "approve",
    });
    const rejectedId = await submit(
      "sub-member-2",
      "Rejected Scent",
      "House Five"
    );
    await applyAdminSubmissionAction(db, actor, rejectedId, {
      action: "reject",
    });

    const pending = await listAdminSubmissions(db);
    expect(pending.items.map((item) => item.id).sort()).toEqual(
      [...pendingIds].sort()
    );
    expect(pending.items.every((item) => item.status === "pending")).toBe(true);
    expect(pending.page).toBe(1);
    expect(pending.pageSize).toBe(ADMIN_SUBMISSION_PAGE_SIZE);

    const first = pending.items.find((item) => item.name === "Amber Oud");
    expect(first).toMatchObject({
      name: "Amber Oud",
      brandName: "House One",
      notesText: "Smoky resin.",
      status: "pending",
      reviewNote: null,
      reviewedAt: null,
      submitter: {
        id: "sub-member",
        email: "member@example.com",
        name: "Member One",
      },
    });
    expect(Object.keys(first!).sort()).toEqual(
      [
        "brandName",
        "createdAt",
        "id",
        "name",
        "notesText",
        "reviewNote",
        "reviewedAt",
        "status",
        "submitter",
        "updatedAt",
      ].sort()
    );

    const approved = await listAdminSubmissions(db, { status: "approved" });
    expect(approved.items.map((item) => item.id)).toEqual([approvedId]);
    expect(approved.items[0]?.reviewNote).toBeNull();

    const rejected = await listAdminSubmissions(db, { status: "rejected" });
    expect(rejected.items.map((item) => item.id)).toEqual([rejectedId]);

    const all = await listAdminSubmissions(db, { status: "all" });
    expect(all.total).toBe(5);

    expect((await listAdminSubmissions(db, { q: "citrus" })).items).toHaveLength(1);
    expect((await listAdminSubmissions(db, { q: "house three" })).items).toHaveLength(1);
    expect((await listAdminSubmissions(db, { q: "green and wet" })).items).toHaveLength(1);
    expect((await listAdminSubmissions(db, { q: "member2@example.com" })).items)
      .toHaveLength(1);
    expect((await listAdminSubmissions(db, { q: "Member One" })).total).toBe(2);
    expect((await listAdminSubmissions(db, { q: "100%_match" })).total).toBe(0);

    const pageOne = await listAdminSubmissions(db, {
      status: "all",
      pageSize: 2,
    });
    expect(pageOne.pageCount).toBe(3);
    expect(pageOne.items).toHaveLength(2);
    const pageTwo = await listAdminSubmissions(db, {
      status: "all",
      pageSize: 2,
      page: 2,
    });
    expect(pageTwo.page).toBe(2);
    const clamped = await listAdminSubmissions(db, {
      status: "all",
      pageSize: 2,
      page: 99,
    });
    expect(clamped.page).toBe(3);
    expect(clamped.items).toHaveLength(1);
  });

  it("reads one suggestion with submitter info and handles legacy rows", async () => {
    const id = await submit("sub-member", "Read One", "House Read");
    const item = await getAdminSubmission(db, id);
    expect(item).not.toBeNull();
    expect(item).toMatchObject({
      id,
      name: "Read One",
      brandName: "House Read",
      submitter: {
        id: "sub-member",
        email: "member@example.com",
        name: "Member One",
      },
    });
    expect(await getAdminSubmission(db, 999_999)).toBeNull();

    const [legacy] = await db
      .insert(schema.fragranceSubmissions)
      .values({
        name: "Legacy Suggestion",
        brandName: "Legacy House",
        contactEmail: "legacy@example.com",
        status: "pending",
      })
      .returning({ id: schema.fragranceSubmissions.id });
    expect(legacy).toBeDefined();
    const legacyItem = await getAdminSubmission(db, legacy!.id);
    expect(legacyItem?.submitter).toBeNull();
    expect(legacyItem?.reviewNote).toBeNull();
  });

  it("approves and rejects only pending suggestions with audit rows", async () => {
    const approveId = await submit(
      "sub-member",
      "Approve Me",
      "House Audit",
      "A suggestion to approve."
    );
    const approved = await applyAdminSubmissionAction(db, actor, approveId, {
      action: "approve",
      reviewNote: "  Looks accurate and useful.  ",
    });
    expect(approved).toEqual({
      ok: true,
      changed: true,
      status: "approved",
    });

    const [row] = await db
      .select()
      .from(schema.fragranceSubmissions)
      .where(eq(schema.fragranceSubmissions.id, approveId));
    expect(row).toMatchObject({
      status: "approved",
      reviewedByUserId: actor.id,
      reviewNote: "Looks accurate and useful.",
    });
    expect(row?.reviewedAt).toBeInstanceOf(Date);

    const [audit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(
        and(
          eq(schema.adminAuditLog.entityType, "fragrance_submission"),
          eq(schema.adminAuditLog.entityId, String(approveId))
        )
      );
    expect(audit).toMatchObject({
      action: "submission.approve",
      entityType: "fragrance_submission",
      entityId: String(approveId),
      actorUserId: actor.id,
      actorEmail: actor.email,
      metadata: { reviewNote: "Looks accurate and useful." },
    });
    expect(audit?.summary).toContain("Approve Me");
    expect(audit?.summary).toContain("House Audit");

    const again = await applyAdminSubmissionAction(db, actor, approveId, {
      action: "reject",
    });
    expect(again).toMatchObject({ ok: false, code: "already_reviewed" });
    expect(again.ok === false && again.message).toContain("approved");

    const rejectId = await submit("sub-member", "Reject Me", "House Audit");
    const rejected = await applyAdminSubmissionAction(db, actor, rejectId, {
      action: "reject",
      reviewNote: "   ",
    });
    expect(rejected).toEqual({
      ok: true,
      changed: true,
      status: "rejected",
    });
    const [rejectedRow] = await db
      .select()
      .from(schema.fragranceSubmissions)
      .where(eq(schema.fragranceSubmissions.id, rejectId));
    expect(rejectedRow).toMatchObject({
      status: "rejected",
      reviewedByUserId: actor.id,
      reviewNote: null,
    });
    const [rejectAudit] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(
        and(
          eq(schema.adminAuditLog.action, "submission.reject"),
          eq(schema.adminAuditLog.entityId, String(rejectId))
        )
      );
    expect(rejectAudit?.metadata).toEqual({ reviewNote: null });

    const missing = await applyAdminSubmissionAction(db, actor, 999_999, {
      action: "approve",
    });
    expect(missing).toMatchObject({ ok: false, code: "not_found" });

    const counts = await getAdminSubmissionCounts(db);
    expect(counts.pending).toBeGreaterThanOrEqual(1);
    expect(counts.approved).toBeGreaterThanOrEqual(2);
    expect(counts.rejected).toBeGreaterThanOrEqual(2);
  });

  it("keeps audit rows when accounts are deleted and cascades submitter rows", async () => {
    await addUser("temp-reviewer", { role: "admin" });
    await addUser("temp-submitter");
    const reviewer = { id: "temp-reviewer", email: "temp-reviewer@example.com" };
    const id = await submit("temp-submitter", "Cascade Suggestion", "Cascade House");
    const reviewed = await applyAdminSubmissionAction(db, reviewer, id, {
      action: "approve",
      reviewNote: "Reviewed by a temp admin.",
    });
    expect(reviewed.ok).toBe(true);

    await db.delete(schema.users).where(eq(schema.users.id, "temp-reviewer"));
    const [afterReviewerDelete] = await db
      .select()
      .from(schema.fragranceSubmissions)
      .where(eq(schema.fragranceSubmissions.id, id));
    expect(afterReviewerDelete?.reviewedByUserId).toBeNull();
    const [auditAfterReviewerDelete] = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.entityId, String(id)));
    expect(auditAfterReviewerDelete).toMatchObject({
      actorUserId: null,
      actorEmail: "temp-reviewer@example.com",
      action: "submission.approve",
    });

    await db.delete(schema.users).where(eq(schema.users.id, "temp-submitter"));
    expect(await getAdminSubmission(db, id)).toBeNull();
  });
});
