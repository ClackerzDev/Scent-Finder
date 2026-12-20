import "server-only";
import { eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { users } from "../db/schema";
import type { SavedPreferences } from "../preferences/account";
import { readSavedPreferences } from "./preferences";

/**
 * Signed-in account export.
 *
 * Returns only the signed-in user's own account metadata and saved brief in
 * the canonical preference shape. Password hashes, sessions, OAuth accounts,
 * verification tokens, and admin audit rows are never included.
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

  const savedBrief = await readSavedPreferences(db, userId);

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
  };
}
