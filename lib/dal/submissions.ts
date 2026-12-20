import "server-only";
import { and, count, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { getDb } from "../db/client";
import { fragranceSubmissions, users } from "../db/schema";
import {
  SUBMISSION_LIMITS,
  type UserSubmissionItem,
} from "../submissions/types";

/**
 * Member-facing fragrance suggestions DAL.
 *
 * Creation locks the submitter's user row so duplicate-pending checks and the
 * pending cap are serialized per account. Every list is scoped by the
 * server-verified session user id.
 */

export interface SubmissionCreateInput {
  name: string;
  brandName: string;
  notesText?: string | null;
}

export type CreateSubmissionResult =
  | { ok: true; item: UserSubmissionItem }
  | {
      ok: false;
      code: "account_not_found" | "duplicate_pending" | "pending_limit";
      message: string;
    };

type SubmissionRow = {
  id: number;
  name: string;
  brandName: string;
  notesText: string | null;
  status: "pending" | "approved" | "rejected";
  createdAt: Date;
  updatedAt: Date;
  reviewedAt: Date | null;
};

export function toUserSubmissionItem(row: SubmissionRow): UserSubmissionItem {
  return {
    id: row.id,
    name: row.name,
    brandName: row.brandName,
    notesText: row.notesText,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

export async function readUserSubmissions(
  db: Database,
  userId: string
): Promise<UserSubmissionItem[]> {
  const rows = await db
    .select({
      id: fragranceSubmissions.id,
      name: fragranceSubmissions.name,
      brandName: fragranceSubmissions.brandName,
      notesText: fragranceSubmissions.notesText,
      status: fragranceSubmissions.status,
      createdAt: fragranceSubmissions.createdAt,
      updatedAt: fragranceSubmissions.updatedAt,
      reviewedAt: fragranceSubmissions.reviewedAt,
    })
    .from(fragranceSubmissions)
    .where(eq(fragranceSubmissions.userId, userId))
    .orderBy(desc(fragranceSubmissions.createdAt), desc(fragranceSubmissions.id));

  return rows.map(toUserSubmissionItem);
}

export async function createUserSubmission(
  db: Database,
  userId: string,
  input: SubmissionCreateInput
): Promise<CreateSubmissionResult> {
  const name = input.name.trim();
  const brandName = input.brandName.trim();
  const notesText = input.notesText?.trim() || null;

  return db.transaction(async (tx) => {
    // Serialize submissions per account so two concurrent requests cannot both
    // slip past the duplicate check or the pending cap.
    const [account] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .for("update");

    if (!account) {
      return {
        ok: false,
        code: "account_not_found",
        message: "That account no longer exists.",
      };
    }

    const [pendingRow] = await tx
      .select({ value: count() })
      .from(fragranceSubmissions)
      .where(
        and(
          eq(fragranceSubmissions.userId, userId),
          eq(fragranceSubmissions.status, "pending")
        )
      );
    if (Number(pendingRow?.value ?? 0) >= SUBMISSION_LIMITS.maxPendingPerUser) {
      return {
        ok: false,
        code: "pending_limit",
        message: `You already have ${SUBMISSION_LIMITS.maxPendingPerUser} pending suggestions. Wait for those to be reviewed before adding more.`,
      };
    }

    const [duplicate] = await tx
      .select({ id: fragranceSubmissions.id })
      .from(fragranceSubmissions)
      .where(
        and(
          eq(fragranceSubmissions.userId, userId),
          eq(fragranceSubmissions.status, "pending"),
          sql`lower(${fragranceSubmissions.name}) = ${name.toLowerCase()}`,
          sql`lower(${fragranceSubmissions.brandName}) = ${brandName.toLowerCase()}`
        )
      )
      .limit(1);
    if (duplicate) {
      return {
        ok: false,
        code: "duplicate_pending",
        message:
          "You already have a pending suggestion for that fragrance and brand.",
      };
    }

    const now = new Date();
    const [row] = await tx
      .insert(fragranceSubmissions)
      .values({
        userId,
        name,
        brandName,
        notesText,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: fragranceSubmissions.id,
        name: fragranceSubmissions.name,
        brandName: fragranceSubmissions.brandName,
        notesText: fragranceSubmissions.notesText,
        status: fragranceSubmissions.status,
        createdAt: fragranceSubmissions.createdAt,
        updatedAt: fragranceSubmissions.updatedAt,
        reviewedAt: fragranceSubmissions.reviewedAt,
      });

    if (!row) {
      throw new Error("Failed to create fragrance submission.");
    }

    return { ok: true, item: toUserSubmissionItem(row) };
  });
}

export async function getUserSubmissions(
  userId: string
): Promise<UserSubmissionItem[]> {
  const db = await getDb();
  return readUserSubmissions(db, userId);
}

export async function submitFragranceSuggestion(
  userId: string,
  input: SubmissionCreateInput
): Promise<CreateSubmissionResult> {
  const db = await getDb();
  return createUserSubmission(db, userId, input);
}
