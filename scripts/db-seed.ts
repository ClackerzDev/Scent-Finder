import path from "node:path";
import { loadEnvConfig } from "@next/env";
import * as schema from "../lib/db/schema";
import type { Database } from "../lib/db/client";
import { seedDatabase } from "../lib/seed/seed-database";

loadEnvConfig(process.cwd());

/**
 * Seeds the catalog.
 *
 * - With `DIRECT_DATABASE_URL` or `DATABASE_URL`: migrates and seeds that
 *   Postgres (Neon). Uses the direct URL when both exist.
 * - Without a URL: migrates and seeds an in-memory PGlite database, then exits.
 *   This is a smoke test of the schema and seed, not a persistent database.
 */
async function main() {
  const url =
    process.env.DIRECT_DATABASE_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.DATABASE_URL;

  if (url) {
    const [{ default: postgres }, { drizzle }, { migrate }] = await Promise.all([
      import("postgres"),
      import("drizzle-orm/postgres-js"),
      import("drizzle-orm/postgres-js/migrator"),
    ]);

    const client = postgres(url, { max: 1, prepare: false });
    const db = drizzle(client, { schema });

    await migrate(db, {
      migrationsFolder: path.join(process.cwd(), "drizzle"),
    });
    const result = await seedDatabase(db as unknown as Database);
    await client.end();

    console.log(
      `Seeded ${result.fragrances} fragrances, ${result.notes} notes, and ${result.brands} brands into ${new URL(url).host}.`
    );
    return;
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
  const result = await seedDatabase(db as unknown as Database);
  await pg.close();

  console.log(
    `No DATABASE_URL set. Verified the migration and seed against in-memory PGlite: ${result.fragrances} fragrances, ${result.notes} notes, ${result.brands} brands.`
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
