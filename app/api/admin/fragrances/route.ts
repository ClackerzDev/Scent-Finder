import { revalidateTag } from "next/cache";
import { createAdminFragrance } from "@/lib/admin/fragrances-dal";
import {
  adminError,
  adminJson,
  formatZodIssues,
  guardAdminWrite,
  readAdminJsonBody,
} from "@/lib/admin/http";
import { adminFragranceInputSchema } from "@/lib/admin/schema";
import { CATALOG_TAG } from "@/lib/dal/catalog";
import { getDb } from "@/lib/db/client";

/**
 * POST /api/admin/fragrances
 *
 * Creates an admin-owned fragrance and its brand (when inline), note pyramid,
 * families, and occasions in one transaction. Revalidates the cached catalog so
 * `/finder` and `/match` pick up the change.
 */

const MAX_BODY_BYTES = 32 * 1024;

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardAdminWrite(request);
  if (!guarded.ok) return guarded.response;

  const bodyResult = await readAdminJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = adminFragranceInputSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error);
    return adminError(
      400,
      "invalid_input",
      issues[0]?.message ?? "Check the fragrance form and try again.",
      { issues }
    );
  }

  try {
    const db = await getDb();
    const result = await createAdminFragrance(
      db,
      guarded.admin,
      parsed.data
    );
    if (!result.ok) {
      const status =
        result.code === "slug_taken" || result.code === "brand_exists"
          ? 409
          : 422;
      return adminError(status, result.code, result.message, {
        issues: result.issues ?? [],
      });
    }

    revalidateTag(CATALOG_TAG, "max");
    return adminJson(
      { ok: true, fragrance: { id: result.id, slug: result.slug } },
      { status: 201 }
    );
  } catch (error) {
    console.error(
      "[admin/catalog] failed to create fragrance:",
      error instanceof Error ? error.message : "unknown error"
    );
    return adminError(
      500,
      "create_failed",
      "We couldn't save that fragrance right now. Try again."
    );
  }
}
