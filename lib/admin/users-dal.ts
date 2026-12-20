import "server-only";
import { and, asc, count, desc, eq, ilike, or } from "drizzle-orm";
import type { Database } from "../db/client";
import {
  adminAuditLog,
  fragranceSubmissions,
  fragrances,
  sessions,
  userPreferences,
  users,
} from "../db/schema";
import { writeAdminAudit } from "./audit";
import type {
  AdminAuditItem,
  AdminOverview,
  AdminRole,
  AdminUserActionInput,
  AdminUserListItem,
  AdminUserPage,
} from "./types";

export const ADMIN_USER_PAGE_SIZE = 20;

export interface AdminUserListQuery {
  q?: string;
  page?: number;
  pageSize?: number;
}

export type AdminUserActionErrorCode =
  | "not_found"
  | "last_admin"
  | "self_forbidden"
  | "not_eligible";

export type AdminUserActionResult =
  | { ok: true; changed: boolean }
  | { ok: false; code: AdminUserActionErrorCode; message: string };

function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function clampPage(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.floor(value));
}

function clampPageSize(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return ADMIN_USER_PAGE_SIZE;
  }
  return Math.min(100, Math.max(1, Math.floor(value)));
}

function toUserListItem(row: {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  role: AdminRole;
  banned: boolean;
  banReason: string | null;
  createdAt: Date;
  briefUpdatedAt: Date | null;
}): AdminUserListItem {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    emailVerified: row.emailVerified,
    role: row.role,
    banned: row.banned,
    banReason: row.banReason,
    createdAt: row.createdAt.toISOString(),
    briefUpdatedAt: row.briefUpdatedAt?.toISOString() ?? null,
  };
}

/**
 * Admin user directory. Only account metadata and the saved-brief timestamp
 * are selected; saved brief answers are never read into this list.
 */
export async function listAdminUsers(
  db: Database,
  query: AdminUserListQuery = {}
): Promise<AdminUserPage> {
  const search = query.q?.trim() ?? "";
  const pageSize = clampPageSize(query.pageSize);
  const requestedPage = clampPage(query.page);
  const where =
    search.length > 0
      ? or(
          ilike(users.email, likePattern(search)),
          ilike(users.name, likePattern(search))
        )
      : undefined;

  const [totalRow] = await db
    .select({ value: count() })
    .from(users)
    .where(where);
  const total = Number(totalRow?.value ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerified: users.emailVerified,
      role: users.role,
      banned: users.banned,
      banReason: users.banReason,
      createdAt: users.createdAt,
      briefUpdatedAt: userPreferences.updatedAt,
    })
    .from(users)
    .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
    .where(where)
    .orderBy(desc(users.createdAt), asc(users.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map(toUserListItem),
    total,
    page,
    pageSize,
    pageCount,
  };
}

export async function getAdminOverview(db: Database): Promise<AdminOverview> {
  const [
    userCountRow,
    verifiedRow,
    bannedRow,
    adminRow,
    briefRow,
    fragranceCountRow,
    publishedRow,
    draftRow,
    archivedRow,
    adminFragranceRow,
    pendingSubmissionRow,
    recentUserRows,
    recentAuditRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(users),
    db
      .select({ value: count() })
      .from(users)
      .where(eq(users.emailVerified, true)),
    db.select({ value: count() }).from(users).where(eq(users.banned, true)),
    db.select({ value: count() }).from(users).where(eq(users.role, "admin")),
    db.select({ value: count() }).from(userPreferences),
    db.select({ value: count() }).from(fragrances),
    db
      .select({ value: count() })
      .from(fragrances)
      .where(eq(fragrances.status, "published")),
    db
      .select({ value: count() })
      .from(fragrances)
      .where(eq(fragrances.status, "draft")),
    db
      .select({ value: count() })
      .from(fragrances)
      .where(eq(fragrances.status, "archived")),
    db
      .select({ value: count() })
      .from(fragrances)
      .where(eq(fragrances.catalogSource, "admin")),
    db
      .select({ value: count() })
      .from(fragranceSubmissions)
      .where(eq(fragranceSubmissions.status, "pending")),
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        banned: users.banned,
        emailVerified: users.emailVerified,
        createdAt: users.createdAt,
        briefUpdatedAt: userPreferences.updatedAt,
      })
      .from(users)
      .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
      .orderBy(desc(users.createdAt), asc(users.id))
      .limit(5),
    db
      .select({
        id: adminAuditLog.id,
        actorEmail: adminAuditLog.actorEmail,
        action: adminAuditLog.action,
        entityType: adminAuditLog.entityType,
        entityId: adminAuditLog.entityId,
        summary: adminAuditLog.summary,
        createdAt: adminAuditLog.createdAt,
      })
      .from(adminAuditLog)
      .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
      .limit(10),
  ]);

  const value = (row: { value: number } | undefined): number =>
    Number(row?.value ?? 0);

  const recentAudit: AdminAuditItem[] = recentAuditRows.map((row) => ({
    id: row.id,
    actorEmail: row.actorEmail,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    summary: row.summary,
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    counts: {
      users: value(userCountRow[0]),
      verifiedUsers: value(verifiedRow[0]),
      bannedUsers: value(bannedRow[0]),
      admins: value(adminRow[0]),
      usersWithBrief: value(briefRow[0]),
      fragrances: value(fragranceCountRow[0]),
      publishedFragrances: value(publishedRow[0]),
      draftFragrances: value(draftRow[0]),
      archivedFragrances: value(archivedRow[0]),
      adminFragrances: value(adminFragranceRow[0]),
      pendingSubmissions: value(pendingSubmissionRow[0]),
    },
    recentUsers: recentUserRows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      banned: row.banned,
      emailVerified: row.emailVerified,
      createdAt: row.createdAt.toISOString(),
      briefUpdatedAt: row.briefUpdatedAt?.toISOString() ?? null,
    })),
    recentAudit,
  };
}

/**
 * Apply promote/demote/ban/unban to a user. Runs in one transaction with row
 * locks so two admins cannot concurrently remove the last active admin. Active
 * admin rows are locked first in id order, which also serializes concurrent
 * admin mutations without lock-order deadlocks.
 */
export async function applyAdminUserAction(
  db: Database,
  actor: { id: string; email: string },
  targetId: string,
  input: AdminUserActionInput
): Promise<AdminUserActionResult> {
  return db.transaction(async (tx) => {
    const activeAdmins = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.role, "admin"),
          eq(users.banned, false),
          eq(users.emailVerified, true)
        )
      )
      .orderBy(asc(users.id))
      .for("update");

    const [target] = await tx
      .select({
        id: users.id,
        email: users.email,
        emailVerified: users.emailVerified,
        role: users.role,
        banned: users.banned,
      })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1)
      .for("update");

    if (!target) {
      return {
        ok: false,
        code: "not_found",
        message: "That user no longer exists.",
      };
    }

    const targetIsActiveAdmin =
      target.role === "admin" && !target.banned && target.emailVerified;
    const now = new Date();

    switch (input.action) {
      case "promote": {
        if (target.role === "admin") {
          return { ok: true, changed: false };
        }
        if (!target.emailVerified || target.banned) {
          return {
            ok: false,
            code: "not_eligible",
            message:
              "Verify this user's email and lift any ban before promoting them.",
          };
        }
        await tx
          .update(users)
          .set({ role: "admin", updatedAt: now })
          .where(eq(users.id, targetId));
        await writeAdminAudit(tx, actor, {
          action: "user.promote",
          entityType: "user",
          entityId: targetId,
          summary: `Promoted ${target.email} to admin.`,
          metadata: { from: "user", to: "admin" },
        });
        return { ok: true, changed: true };
      }

      case "demote": {
        if (target.role === "user") {
          return { ok: true, changed: false };
        }
        if (targetIsActiveAdmin && activeAdmins.length <= 1) {
          return {
            ok: false,
            code: "last_admin",
            message:
              "Promote another active admin before demoting this one.",
          };
        }
        await tx
          .update(users)
          .set({ role: "user", updatedAt: now })
          .where(eq(users.id, targetId));
        await writeAdminAudit(tx, actor, {
          action: "user.demote",
          entityType: "user",
          entityId: targetId,
          summary: `Demoted ${target.email} from admin to user.`,
          metadata: { from: "admin", to: "user" },
        });
        return { ok: true, changed: true };
      }

      case "ban": {
        if (targetId === actor.id) {
          return {
            ok: false,
            code: "self_forbidden",
            message: "You cannot ban your own account.",
          };
        }
        if (target.banned) {
          return { ok: true, changed: false };
        }
        if (targetIsActiveAdmin && activeAdmins.length <= 1) {
          return {
            ok: false,
            code: "last_admin",
            message: "The last active admin cannot be banned.",
          };
        }
        const reason = input.reason?.trim().slice(0, 200) || null;
        await tx
          .update(users)
          .set({
            banned: true,
            banReason: reason,
            bannedAt: now,
            updatedAt: now,
          })
          .where(eq(users.id, targetId));
        // Existing sessions are revoked immediately; the session-create hook
        // in lib/auth.ts blocks new sessions while `banned` stays true.
        await tx.delete(sessions).where(eq(sessions.userId, targetId));
        await writeAdminAudit(tx, actor, {
          action: "user.ban",
          entityType: "user",
          entityId: targetId,
          summary: `Banned ${target.email}.`,
          metadata: { reason },
        });
        return { ok: true, changed: true };
      }

      case "unban": {
        if (!target.banned) {
          return { ok: true, changed: false };
        }
        await tx
          .update(users)
          .set({
            banned: false,
            banReason: null,
            bannedAt: null,
            updatedAt: now,
          })
          .where(eq(users.id, targetId));
        await writeAdminAudit(tx, actor, {
          action: "user.unban",
          entityType: "user",
          entityId: targetId,
          summary: `Unbanned ${target.email}.`,
        });
        return { ok: true, changed: true };
      }
    }
  });
}

export async function deleteUserAsAdmin(
  db: Database,
  actor: { id: string; email: string },
  targetId: string
): Promise<AdminUserActionResult> {
  return db.transaction(async (tx) => {
    // Same lock order as applyAdminUserAction so the last-admin invariant also
    // holds when a demotion, ban, and deletion race each other.
    const activeAdmins = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.role, "admin"),
          eq(users.banned, false),
          eq(users.emailVerified, true)
        )
      )
      .orderBy(asc(users.id))
      .for("update");

    const [target] = await tx
      .select({
        id: users.id,
        email: users.email,
        emailVerified: users.emailVerified,
        role: users.role,
        banned: users.banned,
      })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1)
      .for("update");

    if (!target) {
      return {
        ok: false,
        code: "not_found",
        message: "That user no longer exists.",
      };
    }
    if (targetId === actor.id) {
      return {
        ok: false,
        code: "self_forbidden",
        message: "Delete your own account from Account settings instead.",
      };
    }

    const targetIsActiveAdmin =
      target.role === "admin" && !target.banned && target.emailVerified;
    if (targetIsActiveAdmin && activeAdmins.length <= 1) {
      return {
        ok: false,
        code: "last_admin",
        message: "Promote another active admin before deleting this one.",
      };
    }

    // Sessions, accounts, saved briefs, and preference children cascade from
    // the user row; audit entries keep only the actor id (SET NULL) and the
    // deleted target's id in `entityId`.
    await tx.delete(users).where(eq(users.id, targetId));
    await writeAdminAudit(tx, actor, {
      action: "user.delete",
      entityType: "user",
      entityId: targetId,
      summary: `Deleted user ${target.email}.`,
      metadata: { role: target.role, banned: target.banned },
    });
    return { ok: true, changed: true };
  });
}
