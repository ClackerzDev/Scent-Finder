import path from "node:path";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { resolveDatabaseMode } from "./runtime";
import * as schema from "./schema";

/**
 * One database API, two drivers.
 *
 * - `DATABASE_URL` set (dev against Neon, or production): `postgres-js` with the
 *   pooled Neon host. `prepare: false` keeps it compatible with PgBouncer
 *   transaction pooling.
 * - No `DATABASE_URL` (local development, tests, CI, `next build` without
 *   credentials): embedded PGlite, Postgres compiled to WASM, in memory. It runs
 *   the same SQL migrations and the same seed, so behavior matches Neon for the
 *   catalog queries. It is never used when a URL is present.
 *
 * Both drivers are cast to the PGlite database type because they expose the same
 * Drizzle query builder for this schema; the cast is contained here and does not
 * weaken column-level typing.
 */
export type Database = PgliteDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __scentMatchDb?: Promise<Database>;
};

export function getDb(): Promise<Database> {
  if (!globalForDb.__scentMatchDb) {
    globalForDb.__scentMatchDb = createDb();
  }
  return globalForDb.__scentMatchDb;
}

async function createDb(): Promise<Database> {
  const mode = resolveDatabaseMode();

  if (mode === "postgres") {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) {
      // resolveDatabaseMode only returns "postgres" when a URL is present.
      throw new Error("DATABASE_URL disappeared after database mode selection.");
    }

    const [{ default: postgres }, { drizzle }] = await Promise.all([
      import("postgres"),
      import("drizzle-orm/postgres-js"),
    ]);

    const client = postgres(url, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
    });

    return drizzle(client, { schema }) as unknown as Database;
  }

  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);

  const pg = new PGlite();
  await pg.waitReady;

  const db = drizzle(pg, { schema });
  await migrate(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });

  const { seedDatabase } = await import("../seed/seed-database");
  await seedDatabase(db);

  return db;
}
