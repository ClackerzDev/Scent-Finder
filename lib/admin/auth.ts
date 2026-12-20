import "server-only";
import { eq } from "drizzle-orm";
import { getSessionUser } from "../auth";
import { getDb } from "../db/client";
import { users } from "../db/schema";
import type { AdminIdentity } from "./types";

/**
 * Admin authorization.
 *
 * Every admin page and API route calls this on each request. A session alone
 * is never enough: the user row is re-read from the database and must be a
 * verified, unbanned account whose current `role` is `admin`. Role data sent
 * from the client or cached in the session cookie is never trusted.
 */

export type AdminAccess =
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "ok"; admin: AdminIdentity };

export async function resolveAdminAccess(
  headers: Headers
): Promise<AdminAccess> {
  const sessionUser = await getSessionUser(headers);
  if (!sessionUser) return { status: "unauthenticated" };

  const db = await getDb();
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerified: users.emailVerified,
      role: users.role,
      banned: users.banned,
    })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .limit(1);

  if (
    !row ||
    row.role !== "admin" ||
    row.banned ||
    !row.emailVerified
  ) {
    return { status: "forbidden" };
  }

  return {
    status: "ok",
    admin: { id: row.id, email: row.email, name: row.name },
  };
}
