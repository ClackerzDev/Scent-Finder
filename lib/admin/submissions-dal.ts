import "server-only";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import type { Database } from "../db/client";
import { fragranceSubmissions, users } from "../db/schema";
import type {
  AdminSubmissionAction,
  AdminSubmissionItem,
  AdminSubmissionPage,
  SubmissionStatus,
} from "../submissions/types";
import { SUBMISSION_LIMITS } from "../submissions/types";
import { writeAdminAudit } from "./audit";

/**
 * Admin moderation DAL for member fragrance suggestions.
 *
 * Lists expose the suggestion content and submitter identity needed to review
 * it, never saved-brief answers or credentials. Approve/reject runs in a
 * transaction with a row lock, updates the review fields, and appends an audit
 * row. Only pending suggestions can be reviewed.
 */

export const ADMIN_SUBMISSION_PAGE_SIZE = 20;

export type AdminSubmissionStatusFilter = SubmissionStatus | "all";

export interface AdminSubmissionListQuery {
  q?: string;
  status?: AdminSubmissionStatusFilter;
  page?: number;
  pageSize?: number;
}

export type AdminSubmissionActionErrorCode =
  | "not_found"
  | "already_reviewed";

export type AdminSubmissionActionResult =
  | { ok: true; changed: boolean; status: SubmissionStatus }
  | {
      ok: false;
      code: AdminSubmissionActionErrorCode;
      message: string;
    };

function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function clampPage(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.floor(value));
}

function clampPageSize(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return ADMIN_SUBMISSION_PAGE_SIZE;
  }
  return Math.min(100, Math.max(1, Math.floor(value)));
}

type SubmissionRow = {
  id: number;
  name: string;
  brandName: string;
  notesText: string | null;
  status: SubmissionStatus;
  reviewNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  reviewedAt: Date | null;
  submitterId: string | null;
  submitterEmail: string | null;
  submitterName: string | null;
};

function toAdminSubmissionItem(row: SubmissionRow): AdminSubmissionItem {
  return {
    id: row.id,
    name: row.name,
    brandName: row.brandName,
    notesText: row.notesText,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewNote: row.reviewNote,
    submitter:
      row.submitterId && row.submitterEmail !== null
        ? {
            id: row.submitterId,
            email: row.submitterEmail,
            name: row.submitterName ?? "",
          }
        : null,
  };
}

const submissionSelect = {
  id: fragranceSubmissions.id,
  name: fragranceSubmissions.name,
  brandName: fragranceSubmissions.brandName,
  notesText: fragranceSubmissions.notesText,
  status: fragranceSubmissions.status,
  reviewNote: fragranceSubmissions.reviewNote,
  createdAt: fragranceSubmissions.createdAt,
  updatedAt: fragranceSubmissions.updatedAt,
  reviewedAt: fragranceSubmissions.reviewedAt,
  submitterId: users.id,
  submitterEmail: users.email,
  submitterName: users.name,
};

export async function listAdminSubmissions(
  db: Database,
  query: AdminSubmissionListQuery = {}
): Promise<AdminSubmissionPage> {
  const search = query.q?.trim() ?? "";
  const status: AdminSubmissionStatusFilter =
    query.status === "approved" ||
    query.status === "rejected" ||
    query.status === "all" ||
    query.status === "pending"
      ? query.status
      : "pending";
  const pageSize = clampPageSize(query.pageSize);
  const requestedPage = clampPage(query.page);

  const conditions = [];
  if (status !== "all") {
    conditions.push(eq(fragranceSubmissions.status, status));
  }
  if (search.length > 0) {
    const pattern = likePattern(search);
    conditions.push(
      or(
        ilike(fragranceSubmissions.name, pattern),
        ilike(fragranceSubmissions.brandName, pattern),
        ilike(fragranceSubmissions.notesText, pattern),
        ilike(users.email, pattern),
        ilike(users.name, pattern)
      )
    );
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRow] = await db
    .select({ value: count() })
    .from(fragranceSubmissions)
    .leftJoin(users, eq(fragranceSubmissions.userId, users.id))
    .where(where);
  const total = Number(totalRow?.value ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);

  const rows = await db
    .select(submissionSelect)
    .from(fragranceSubmissions)
    .leftJoin(users, eq(fragranceSubmissions.userId, users.id))
    .where(where)
    .orderBy(
      desc(fragranceSubmissions.createdAt),
      desc(fragranceSubmissions.id)
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map((row) => toAdminSubmissionItem(row)),
    total,
    page,
    pageSize,
    pageCount,
  };
}

export async function getAdminSubmission(
  db: Database,
  id: number
): Promise<AdminSubmissionItem | null> {
  const [row] = await db
    .select(submissionSelect)
    .from(fragranceSubmissions)
    .leftJoin(users, eq(fragranceSubmissions.userId, users.id))
    .where(eq(fragranceSubmissions.id, id))
    .limit(1);
  return row ? toAdminSubmissionItem(row) : null;
}

export async function applyAdminSubmissionAction(
  db: Database,
  actor: { id: string; email: string },
  submissionId: number,
  input: {
    action: AdminSubmissionAction;
    reviewNote?: string;
  }
): Promise<AdminSubmissionActionResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: fragranceSubmissions.id,
        name: fragranceSubmissions.name,
        brandName: fragranceSubmissions.brandName,
        status: fragranceSubmissions.status,
      })
      .from(fragranceSubmissions)
      .where(eq(fragranceSubmissions.id, submissionId))
      .limit(1)
      .for("update");

    if (!row) {
      return {
        ok: false,
        code: "not_found",
        message: "That suggestion no longer exists.",
      };
    }
    if (row.status !== "pending") {
      return {
        ok: false,
        code: "already_reviewed",
        message: `That suggestion was already ${row.status}. Refresh the list to see the latest state.`,
      };
    }

    const nextStatus: SubmissionStatus =
      input.action === "approve" ? "approved" : "rejected";
    const reviewNote =
      input.reviewNote?.trim().slice(0, SUBMISSION_LIMITS.reviewNote) || null;
    const now = new Date();

    await tx
      .update(fragranceSubmissions)
      .set({
        status: nextStatus,
        reviewedByUserId: actor.id,
        reviewedAt: now,
        reviewNote,
        updatedAt: now,
      })
      .where(eq(fragranceSubmissions.id, submissionId));

    await writeAdminAudit(tx, actor, {
      action:
        input.action === "approve"
          ? "submission.approve"
          : "submission.reject",
      entityType: "fragrance_submission",
      entityId: String(submissionId),
      summary: `${
        input.action === "approve" ? "Approved" : "Rejected"
      } suggestion "${row.name}" by ${row.brandName}.`,
      metadata: { reviewNote },
    });

    return { ok: true, changed: true, status: nextStatus };
  });
}

/** Small helper for admin pages that want counts per status. */
export async function getAdminSubmissionCounts(
  db: Database
): Promise<Record<SubmissionStatus, number>> {
  const rows = await db
    .select({
      status: fragranceSubmissions.status,
      value: count(),
    })
    .from(fragranceSubmissions)
    .groupBy(fragranceSubmissions.status);

  const counts: Record<SubmissionStatus, number> = {
    pending: 0,
    approved: 0,
    rejected: 0,
  };
  for (const row of rows) {
    counts[row.status] = Number(row.value ?? 0);
  }
  return counts;
}
