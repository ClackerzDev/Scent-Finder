/**
 * Database driver selection.
 *
 * The app deliberately falls back to in-memory PGlite for local development,
 * tests, and `next build` prerendering without credentials. That fallback is a
 * development convenience, not a production data store: every process would get
 * its own memory, writes would vanish on restart, and instances would disagree.
 *
 * Production therefore requires `DATABASE_URL`. The only exception is the
 * production build phase, which may intentionally prerender with PGlite so CI
 * can verify the app without secrets. Once `next start` runs, `NEXT_PHASE` is no
 * longer `phase-production-build` and a missing URL fails fast.
 */

export const PRODUCTION_BUILD_PHASE = "phase-production-build";

export type DatabaseMode = "postgres" | "pglite";

export interface DatabaseRuntimeEnv {
  DATABASE_URL?: string;
  NODE_ENV?: string;
  NEXT_PHASE?: string;
}

export function resolveDatabaseMode(
  runtimeEnv: DatabaseRuntimeEnv = process.env
): DatabaseMode {
  if (runtimeEnv.DATABASE_URL?.trim()) {
    return "postgres";
  }

  if (
    runtimeEnv.NODE_ENV === "production" &&
    runtimeEnv.NEXT_PHASE !== PRODUCTION_BUILD_PHASE
  ) {
    throw new Error(
      "DATABASE_URL is required in production. The server refuses to start with in-memory PGlite because catalog data would not persist."
    );
  }

  return "pglite";
}
