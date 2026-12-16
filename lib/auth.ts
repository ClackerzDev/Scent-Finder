import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { resolveAuthSettings, type AuthSettings } from "./auth-config";
import { sendAuthEmail } from "./auth-email";
import { getDb, type Database } from "./db/client";
import * as schema from "./db/schema";
import { env } from "./env";

/**
 * Server-only Better Auth instance.
 *
 * Created lazily because the database driver is async (it imports PGlite or
 * postgres-js on first use). Route handlers and server helpers await `getAuth()`;
 * client components use `lib/auth-client.ts` and never import this module.
 */

type Auth = ReturnType<typeof createAuthInstance>;

const globalForAuth = globalThis as unknown as {
  __scentMatchAuth?: Promise<{ auth: Auth; settings: AuthSettings }>;
};

function scheduleEmail(settings: AuthSettings, message: Parameters<typeof sendAuthEmail>[1]) {
  const send = () =>
    sendAuthEmail(settings, message).catch((error: unknown) => {
      console.error(
        "[auth] failed to deliver auth email:",
        error instanceof Error ? error.message : "unknown error"
      );
    });

  try {
    after(send);
  } catch {
    // No Next request scope (for example a unit test or script): send directly.
    void send();
  }
}

function createAuthInstance(db: Database, settings: AuthSettings) {
  return betterAuth({
    appName: "Scent Match",
    baseURL: settings.baseURL,
    secret: settings.secret,
    trustedOrigins: settings.trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        ...schema,
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        scheduleEmail(settings, {
          to: user.email,
          subject: "Reset your Scent Match password",
          text: [
            "We received a request to reset your Scent Match password.",
            "",
            `Open this link to choose a new password: ${url}`,
            "",
            "If you did not request this, you can ignore this email.",
          ].join("\n"),
        });
      },
      onExistingUserSignUp: async ({ user }) => {
        scheduleEmail(settings, {
          to: user.email,
          subject: "A Scent Match account already uses this email",
          text: [
            "Someone tried to create a Scent Match account with your email address.",
            "",
            "If this was you, sign in instead or reset your password:",
            `${settings.baseURL}/account`,
            "",
            "If it was not you, you can ignore this email.",
          ].join("\n"),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => {
        scheduleEmail(settings, {
          to: user.email,
          subject: "Verify your Scent Match email",
          text: [
            "Confirm your email address to finish setting up your Scent Match account.",
            "",
            `Open this link to verify: ${url}`,
            "",
            "If you did not create this account, you can ignore this email.",
          ].join("\n"),
        });
      },
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 100,
    },
    advanced: {
      cookiePrefix: "scent-match",
    },
    plugins: [nextCookies()],
  });
}

async function createAuth(): Promise<{ auth: Auth; settings: AuthSettings }> {
  const settings = resolveAuthSettings(env);
  const db = await getDb();
  return { auth: createAuthInstance(db, settings), settings };
}

export async function getAuth(): Promise<Auth> {
  if (!globalForAuth.__scentMatchAuth) {
    globalForAuth.__scentMatchAuth = createAuth();
  }
  try {
    return (await globalForAuth.__scentMatchAuth).auth;
  } catch (error) {
    // Do not cache a failed initialization (for example missing production env).
    delete globalForAuth.__scentMatchAuth;
    throw error;
  }
}

export interface SessionUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Resolve the signed-in user from request headers. Every preference query is
 * scoped by the server-verified `id` from this session; a user id sent by the
 * browser is never trusted.
 */
export async function getSessionUser(
  headers: Headers
): Promise<SessionUser | null> {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    emailVerified: session.user.emailVerified,
  };
}
