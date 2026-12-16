import { PRODUCTION_BUILD_PHASE } from "./db/runtime";

/**
 * Pure Better Auth runtime settings.
 *
 * Production runtime requires a strong secret, a public base URL, and an email
 * sender so verification and password-reset messages can actually be delivered.
 * The production build phase is exempt from the email requirement because CI
 * prerenders the static shell without runtime secrets. Development uses a
 * clearly non-production secret and logs auth emails to the server console.
 */

export const DEV_AUTH_SECRET =
  "scent-match-development-only-auth-secret-do-not-use-in-production";

export interface AuthConfigEnv {
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  RESEND_API_KEY?: string;
  AUTH_EMAIL_FROM?: string;
}

export interface AuthSettings {
  baseURL: string;
  secret: string;
  trustedOrigins: string[];
  resendApiKey: string | null;
  emailFrom: string | null;
  /** True only outside production: auth emails are printed to the server log. */
  logAuthEmails: boolean;
}

function isProductionRuntime(
  nodeEnv: string | undefined,
  nextPhase: string | undefined
): boolean {
  return nodeEnv === "production" && nextPhase !== PRODUCTION_BUILD_PHASE;
}

export function resolveAuthSettings(
  configEnv: AuthConfigEnv,
  nodeEnv: string | undefined = process.env.NODE_ENV,
  nextPhase: string | undefined = process.env.NEXT_PHASE
): AuthSettings {
  const production = isProductionRuntime(nodeEnv, nextPhase);

  const configuredSecret = configEnv.BETTER_AUTH_SECRET?.trim();
  const configuredUrl = configEnv.BETTER_AUTH_URL?.trim();
  const resendApiKey = configEnv.RESEND_API_KEY?.trim() || null;
  const emailFrom = configEnv.AUTH_EMAIL_FROM?.trim() || null;

  const missing: string[] = [];
  if (production) {
    if (!configuredSecret || configuredSecret.length < 32) {
      missing.push("BETTER_AUTH_SECRET (at least 32 characters)");
    }
    if (!configuredUrl) missing.push("BETTER_AUTH_URL");
    if (!resendApiKey) missing.push("RESEND_API_KEY");
    if (!emailFrom) missing.push("AUTH_EMAIL_FROM");
  }

  if (missing.length > 0) {
    throw new Error(
      `Auth configuration is incomplete for production:\n${missing.join("\n")}`
    );
  }

  if (configuredSecret && configuredSecret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");
  }

  let baseURL = configuredUrl ?? "http://localhost:3000";
  let parsed: URL;
  try {
    parsed = new URL(baseURL);
  } catch {
    throw new Error("BETTER_AUTH_URL must be an absolute URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must use http or https.");
  }
  baseURL = parsed.origin;

  return {
    baseURL,
    secret: configuredSecret ?? DEV_AUTH_SECRET,
    trustedOrigins: [parsed.origin],
    resendApiKey,
    emailFrom,
    logAuthEmails: !production,
  };
}
