import { loadEnvConfig } from "@next/env";
import { sql } from "drizzle-orm";
import * as schema from "../lib/db/schema";

loadEnvConfig(process.cwd());

/**
 * Bootstrap or grant an admin account from the command line.
 *
 *   npm run grant-admin -- person@example.com
 *
 * This is intentionally a CLI-only operation: no seeded password, no env
 * allowlist, and no HTTP endpoint can promote a user. The target account must
 * already exist, have a verified email, and not be banned, because an admin
 * whose email is unverified or who is banned is not an active admin.
 *
 * Like `db:seed`, this writes only to a configured Postgres database. Without
 * a URL the app falls back to in-memory PGlite, where a role change would
 * vanish on exit, so the script refuses to pretend it worked.
 */

async function main() {
  const rawEmail = process.argv[2];
  if (!rawEmail || process.argv.length > 3) {
    console.error("Usage: npm run grant-admin -- <email>");
    process.exitCode = 1;
    return;
  }

  const email = rawEmail.trim().toLowerCase();
  if (
    email.length === 0 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    console.error("Enter a valid email address for the account to promote.");
    process.exitCode = 1;
    return;
  }

  const url =
    process.env.DIRECT_DATABASE_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.DATABASE_URL;

  if (!url) {
    console.error(
      "No Postgres URL configured. Set DIRECT_DATABASE_URL, DATABASE_URL_UNPOOLED, or DATABASE_URL in .env.local before granting admin."
    );
    process.exitCode = 1;
    return;
  }

  const [{ default: postgres }, { drizzle }] = await Promise.all([
    import("postgres"),
    import("drizzle-orm/postgres-js"),
  ]);

  const client = postgres(url, { max: 1, prepare: false });
  const db = drizzle(client, { schema });

  try {
    const outcome = await db.transaction(async (tx) => {
      const [target] = await tx
        .select({
          id: schema.users.id,
          email: schema.users.email,
          role: schema.users.role,
          banned: schema.users.banned,
          emailVerified: schema.users.emailVerified,
        })
        .from(schema.users)
        .where(sql`lower(${schema.users.email}) = ${email}`)
        .limit(1)
        .for("update");

      if (!target) {
        return {
          ok: false as const,
          message:
            "No account uses that email. Sign up and verify the email in the app first, then run this again.",
        };
      }
      if (target.banned) {
        return {
          ok: false as const,
          message:
            "That account is banned. Lift the ban before granting admin access.",
        };
      }
      if (!target.emailVerified) {
        return {
          ok: false as const,
          message:
            "That account's email is not verified. Verify it before granting admin access.",
        };
      }
      if (target.role === "admin") {
        return {
          ok: true as const,
          changed: false,
          email: target.email,
          message: `${target.email} is already an admin.`,
        };
      }

      const now = new Date();
      await tx
        .update(schema.users)
        .set({ role: "admin", updatedAt: now })
        .where(sql`${schema.users.id} = ${target.id}`);

      await tx.insert(schema.adminAuditLog).values({
        actorUserId: null,
        actorEmail: "cli:grant-admin",
        action: "user.promote",
        entityType: "user",
        entityId: target.id,
        summary: `Promoted ${target.email} to admin via CLI.`,
        metadata: { source: "cli", from: "user", to: "admin" },
      });

      return {
        ok: true as const,
        changed: true,
        email: target.email,
        message: `Granted admin access to ${target.email}. They must sign in again if already signed in.`,
      };
    });

    if (!outcome.ok) {
      console.error(outcome.message);
      process.exitCode = 1;
      return;
    }
    console.log(outcome.message);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
