import "server-only";
import { eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { users } from "../db/schema";
import type { FragranceFeedbackItem } from "../feedback/types";
import type { SavedPreferences } from "../preferences/account";
import type { UserSubmissionItem } from "../submissions/types";
import { readUserFeedback } from "./feedback";
import { readSavedPreferences } from "./preferences";
import { readUserSubmissions } from "./submissions";

/**
 * Signed-in account export.
 *
 * Returns only the signed-in user's own account metadata, saved brief in the
 * canonical preference shape, fragrance feedback, and fragrance suggestions.
 * Password hashes, sessions, OAuth accounts, verification tokens, internal
 * admin review notes, and admin audit rows are never included.
 */

export type AccountExportRole = "user" | "admin";

export interface AccountExportPayload {
  exportedAt: string;
  account: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
    role: AccountExportRole;
    createdAt: string;
    updatedAt: string;
  };
  savedBrief: SavedPreferences | null;
  feedback: FragranceFeedbackItem[];
  submissions: UserSubmissionItem[];
}

export async function buildAccountExport(
  db: Database,
  userId: string,
  exportedAt: Date = new Date()
): Promise<AccountExportPayload | null> {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerified: users.emailVerified,
      role: users.role,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!row) return null;

  const [savedBrief, feedback, submissions] = await Promise.all([
    readSavedPreferences(db, userId),
    readUserFeedback(db, userId),
    readUserSubmissions(db, userId),
  ]);

  return {
    exportedAt: exportedAt.toISOString(),
    account: {
      id: row.id,
      email: row.email,
      name: row.name,
      emailVerified: row.emailVerified,
      role: row.role,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
    savedBrief,
    feedback,
    submissions,
  };
}
