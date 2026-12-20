import { revalidateTag } from "next/cache";
import { updateAdminFragrance } from "@/lib/admin/fragrances-dal";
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
 * PATCH /api/admin/fragrances/[id]
 *
 * Replaces an existing fragrance's editable fields and child rows in one
 * transaction. Editing a seed-owned row marks it as admin-owned, so a later
 * `db:seed` leaves the edited copy alone.
 */

const MAX_BODY_BYTES = 32 * 1024;

function parseId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id <= 2_147_483_647 ? id : null;
}

function catalogErrorStatus(code: string): number {
  if (code === "not_found") return 404;
  if (code === "slug_taken" || code === "brand_exists") return 409;
  if (
    code === "unknown_references" ||
    code === "unknown_brand" ||
    code === "invalid_brand_name"
  ) {
    return 422;
  }
  return 400;
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
): Promise<Response> {
  const guarded = await guardAdminWrite(request);
  if (!guarded.ok) return guarded.response;

  const { id: rawId } = await ctx.params;
  const id = parseId(rawId);
  if (id === null) {
    return adminError(
      400,
      "invalid_id",
      "That fragrance id is not valid."
    );
  }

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
    const result = await updateAdminFragrance(
      db,
      guarded.admin,
      id,
      parsed.data
    );
    if (!result.ok) {
      return adminError(
        catalogErrorStatus(result.code),
        result.code,
        result.message,
        { issues: result.issues ?? [] }
      );
    }

    revalidateTag(CATALOG_TAG, "max");
    return adminJson({
      ok: true,
      fragrance: { id: result.id, slug: result.slug },
    });
  } catch (error) {
    console.error(
      "[admin/catalog] failed to update fragrance:",
      error instanceof Error ? error.message : "unknown error"
    );
    return adminError(
      500,
      "update_failed",
      "We couldn't save that fragrance right now. Try again."
    );
  }
}
