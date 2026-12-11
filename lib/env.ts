import "server-only";
import { z } from "zod";

/**
 * Server environment schema.
 *
 * Every variable is optional until the phase that needs it:
 * - `DATABASE_URL` becomes required in Phase 1 (catalog DB).
 * - Better Auth variables become required in Phase 3.
 * - Rate limiting / Turnstile variables become required in Phase 5.
 *
 * Validation runs at import time so a misconfigured deploy fails fast
 * instead of failing on the first request that reads a secret.
 */
const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.url().optional(),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.url().optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_URL: z.url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function parseServerEnv(): ServerEnv {
  const result = serverEnvSchema.safeParse(process.env);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");

    throw new Error(`Invalid server environment variables:\n${details}`);
  }

  return result.data;
}

export const env = parseServerEnv();
