import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getAuth } from "./auth";
import { getDb } from "./db/client";
import * as schema from "./db/schema";

type TestAuth = Awaited<ReturnType<typeof getAuth>>;
type TestDb = Awaited<ReturnType<typeof getDb>>;

let auth: TestAuth;
let db: TestDb;

const PASSWORD = "correct-horse-battery";

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  auth = await getAuth();
  db = await getDb();
}, 120_000);

afterAll(() => {
  vi.restoreAllMocks();
});

function apiErrorDetails(error: unknown): {
  status: number | string | null;
  code: string | null;
  message: string;
} {
  if (typeof error !== "object" || error === null) {
    return { status: null, code: null, message: String(error) };
  }
  const record = error as Record<string, unknown>;
  const body =
    typeof record.body === "object" && record.body !== null
      ? (record.body as Record<string, unknown>)
      : {};
  return {
    status:
      typeof record.status === "number" || typeof record.status === "string"
        ? record.status
        : typeof record.statusCode === "number"
          ? record.statusCode
          : null,
    code: typeof body.code === "string" ? body.code : null,
    message:
      typeof body.message === "string"
        ? body.message
        : typeof record.message === "string"
          ? record.message
          : "",
  };
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error;
  }
}

async function createVerifiedUser(
  email: string,
  role: "user" | "admin" = "user"
): Promise<string> {
  const result = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: email.split("@")[0]! },
  });
  const userId = result.user.id;
  await db
    .update(schema.users)
    .set({ emailVerified: true, role })
    .where(eq(schema.users.id, userId));
  return userId;
}

async function signInHeaders(email: string): Promise<Headers> {
  const result = await auth.api.signInEmail({
    body: { email, password: PASSWORD },
    returnHeaders: true,
  });
  const setCookies =
    typeof result.headers.getSetCookie === "function"
      ? result.headers.getSetCookie()
      : [result.headers.get("set-cookie") ?? ""];
  const cookie = setCookies
    .filter(Boolean)
    .map((value) => value.split(";")[0]!)
    .join("; ");
  if (!cookie) throw new Error(`sign-in produced no cookie for ${email}`);
  return new Headers({ cookie });
}

async function isolateOnlyActiveAdmin(adminId: string | null): Promise<void> {
  await db.update(schema.users).set({ role: "user" });
  await db
    .update(schema.users)
    .set({ banned: false, banReason: null, bannedAt: null })
    .where(eq(schema.users.id, adminId ?? "__none__"));
  if (adminId) {
    await db
      .update(schema.users)
      .set({ role: "admin", emailVerified: true, banned: false })
      .where(eq(schema.users.id, adminId));
  }
}

async function countFor(
  table: typeof schema.sessions | typeof schema.accounts | typeof schema.users,
  userId: string
): Promise<number> {
  if (table === schema.users) {
    const [row] = await db
      .select({ value: count() })
      .from(schema.users)
      .where(eq(schema.users.id, userId));
    return Number(row?.value ?? 0);
  }
  if (table === schema.sessions) {
    const [row] = await db
      .select({ value: count() })
      .from(schema.sessions)
      .where(eq(schema.sessions.userId, userId));
    return Number(row?.value ?? 0);
  }
  const [row] = await db
    .select({ value: count() })
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, userId));
  return Number(row?.value ?? 0);
}

describe("Better Auth ban hook", () => {
  it("refuses to create a session for a banned account and restores after unban", async () => {
    const email = "ban-hook@example.com";
    const userId = await createVerifiedUser(email);

    await signInHeaders(email);
    const sessionsBefore = await countFor(schema.sessions, userId);
    expect(sessionsBefore).toBe(1);

    await db
      .update(schema.users)
      .set({ banned: true, banReason: "Spam", bannedAt: new Date() })
      .where(eq(schema.users.id, userId));

    const error = await catchError(
      auth.api.signInEmail({ body: { email, password: PASSWORD } })
    );
    expect(error).not.toBeNull();
    const details = apiErrorDetails(error);
    expect(details.code).toBe("BANNED_USER");
    expect(details.status).toBe("FORBIDDEN");
    expect(details.message).toMatch(/disabled/i);
    expect(await countFor(schema.sessions, userId)).toBe(sessionsBefore);

    await db
      .update(schema.users)
      .set({ banned: false, banReason: null, bannedAt: null })
      .where(eq(schema.users.id, userId));

    await signInHeaders(email);
    expect(await countFor(schema.sessions, userId)).toBe(sessionsBefore + 1);
  });
});

describe("Better Auth self-serve deleteUser hook", () => {
  it("rejects a wrong password and deletes an ordinary verified account", async () => {
    const email = "delete-hook-user@example.com";
    const userId = await createVerifiedUser(email);
    const headers = await signInHeaders(email);

    const wrongPassword = await catchError(
      auth.api.deleteUser({
        headers,
        body: { password: "wrong-password" },
      })
    );
    expect(wrongPassword).not.toBeNull();
    expect(apiErrorDetails(wrongPassword).code).toBe("INVALID_PASSWORD");
    expect(await countFor(schema.users, userId)).toBe(1);

    const deleted = await auth.api.deleteUser({
      headers,
      body: { password: PASSWORD },
    });
    expect(deleted).toMatchObject({ success: true, message: "User deleted" });
    expect(await countFor(schema.users, userId)).toBe(0);
    expect(await countFor(schema.sessions, userId)).toBe(0);
    expect(await countFor(schema.accounts, userId)).toBe(0);
  });

  it("refuses to delete the last active admin until another active admin exists", async () => {
    const adminEmail = "delete-hook-admin@example.com";
    const adminId = await createVerifiedUser(adminEmail, "admin");
    await isolateOnlyActiveAdmin(adminId);
    const headers = await signInHeaders(adminEmail);

    const blocked = await catchError(
      auth.api.deleteUser({
        headers,
        body: { password: PASSWORD },
      })
    );
    expect(blocked).not.toBeNull();
    const details = apiErrorDetails(blocked);
    expect(details.code).toBe("LAST_ADMIN");
    expect(details.status).toBe("BAD_REQUEST");
    expect(details.message).toMatch(/last active admin/i);
    expect(await countFor(schema.users, adminId)).toBe(1);

    // A banned or unverified admin does not count as a second active admin.
    const inactiveAdminEmail = "delete-hook-inactive-admin@example.com";
    const inactiveAdminId = await createVerifiedUser(
      inactiveAdminEmail,
      "admin"
    );
    await db
      .update(schema.users)
      .set({ banned: true })
      .where(eq(schema.users.id, inactiveAdminId));
    const stillBlocked = await catchError(
      auth.api.deleteUser({
        headers,
        body: { password: PASSWORD },
      })
    );
    expect(apiErrorDetails(stillBlocked).code).toBe("LAST_ADMIN");

    const secondAdmin = await createVerifiedUser(
      "delete-hook-second-admin@example.com",
      "admin"
    );
    const deleted = await auth.api.deleteUser({
      headers,
      body: { password: PASSWORD },
    });
    expect(deleted).toMatchObject({ success: true });
    expect(await countFor(schema.users, adminId)).toBe(0);
    expect(await countFor(schema.users, secondAdmin)).toBe(1);
  });
});
