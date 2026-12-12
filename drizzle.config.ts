import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

// drizzle-kit only loads `.env`, while Next and the Neon CLI write `.env.local`.
// Load Next's environment here so `db:migrate` and `db:studio` see the same URL
// as the app.
loadEnvConfig(process.cwd());

/**
 * Migrations use the direct (non-pooled) Neon connection when one is present.
 * DDL through a transaction-mode pooler is unreliable; the app itself uses the
 * pooled URL at runtime.
 *
 * `drizzle-kit generate` is offline and does not connect, so a placeholder is
 * fine when no URL is configured. `db:migrate` and `db:seed` require a real one.
 */
const url =
  process.env.DIRECT_DATABASE_URL ??
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL ??
  "postgresql://placeholder:placeholder@localhost:5432/placeholder";

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  dbCredentials: { url },
});
