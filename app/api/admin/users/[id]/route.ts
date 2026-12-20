import {
  adminError,
  adminJson,
  formatZodIssues,
  guardAdminWrite,
  readAdminJsonBody,
} from "@/lib/admin/http";
import { adminUserActionSchema } from "@/lib/admin/schema";
import {
  applyAdminUserAction,
  deleteUserAsAdmin,
  type AdminUserActionErrorCode,
} from "@/lib/admin/users-dal";
import { getDb } from "@/lib/db/client";

/**
 * PATCH/DELETE /api/admin/users/[id]
 *
 * PATCH applies one audited role/ban action. DELETE erases the target account
 * and its cascaded rows. Both refuse to remove the last active admin; neither
 * can ban or delete the acting admin's own account. Authorization is resolved
 * from the session and the database on every request.
 */

const MAX_BODY_BYTES = 4 * 1024;

function parseUserId(raw: string): string | null {
  return raw.length > 0 && raw.length <= 200 && raw === raw.trim() ? raw : null;
}

function actionErrorStatus(code: AdminUserActionErrorCode): number {
  if (code === "not_found") return 404;
  if (code === "self_forbidden") return 403;
  return 409;
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
): Promise<Response> {
  const guarded = await guardAdminWrite(request);
  if (!guarded.ok) return guarded.response;

  const { id: rawId } = await ctx.params;
  const targetId = parseUserId(rawId);
  if (!targetId) {
    return adminError(400, "invalid_id", "That user id is not valid.");
  }

  const bodyResult = await readAdminJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = adminUserActionSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error);
    return adminError(
      400,
      "invalid_input",
      issues[0]?.message ?? "That user action is not valid.",
      { issues }
    );
  }

  try {
    const db = await getDb();
    const result = await applyAdminUserAction(
      db,
      { id: guarded.admin.id, email: guarded.admin.email },
      targetId,
      parsed.data
    );
    if (!result.ok) {
      return adminError(
        actionErrorStatus(result.code),
        result.code,
        result.message
      );
    }
    return adminJson({ ok: true, changed: result.changed });
  } catch (error) {
    console.error(
      "[admin/users] failed to update user:",
      error instanceof Error ? error.message : "unknown error"
    );
    return adminError(
      500,
      "update_failed",
      "We couldn't update that account right now. Try again."
    );
  }
}

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
): Promise<Response> {
  const guarded = await guardAdminWrite(request);
  if (!guarded.ok) return guarded.response;

  const { id: rawId } = await ctx.params;
  const targetId = parseUserId(rawId);
  if (!targetId) {
    return adminError(400, "invalid_id", "That user id is not valid.");
  }

  try {
    const db = await getDb();
    const result = await deleteUserAsAdmin(
      db,
      { id: guarded.admin.id, email: guarded.admin.email },
      targetId
    );
    if (!result.ok) {
      return adminError(
        actionErrorStatus(result.code),
        result.code,
        result.message
      );
    }
    return adminJson({ ok: true, changed: result.changed });
  } catch (error) {
    console.error(
      "[admin/users] failed to delete user:",
      error instanceof Error ? error.message : "unknown error"
    );
    return adminError(
      500,
      "delete_failed",
      "We couldn't delete that account right now. Try again."
    );
  }
}
