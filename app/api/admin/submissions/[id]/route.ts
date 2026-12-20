import {
  adminError,
  adminJson,
  formatZodIssues,
  guardAdminWrite,
  readAdminJsonBody,
} from "@/lib/admin/http";
import { adminSubmissionActionSchema } from "@/lib/admin/schema";
import {
  applyAdminSubmissionAction,
  type AdminSubmissionActionErrorCode,
} from "@/lib/admin/submissions-dal";
import { getDb } from "@/lib/db/client";

/**
 * PATCH /api/admin/submissions/[id]
 *
 * Approves or rejects a pending fragrance suggestion with an optional review
 * note. Authorization is re-checked from the session and database on every
 * request; the status change and audit row commit in one transaction.
 */

const MAX_BODY_BYTES = 4 * 1024;
const ID_PATTERN = /^[1-9]\d{0,9}$/;

function parseSubmissionId(raw: string): number | null {
  if (!ID_PATTERN.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function actionErrorStatus(code: AdminSubmissionActionErrorCode): number {
  if (code === "not_found") return 404;
  return 409;
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
): Promise<Response> {
  const guarded = await guardAdminWrite(request);
  if (!guarded.ok) return guarded.response;

  const { id: rawId } = await ctx.params;
  const submissionId = parseSubmissionId(rawId);
  if (submissionId === null) {
    return adminError(
      400,
      "invalid_id",
      "That suggestion id is not valid."
    );
  }

  const bodyResult = await readAdminJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = adminSubmissionActionSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error);
    return adminError(
      400,
      "invalid_input",
      issues[0]?.message ?? "That review action is not valid.",
      { issues }
    );
  }

  try {
    const db = await getDb();
    const result = await applyAdminSubmissionAction(
      db,
      { id: guarded.admin.id, email: guarded.admin.email },
      submissionId,
      parsed.data
    );
    if (!result.ok) {
      return adminError(
        actionErrorStatus(result.code),
        result.code,
        result.message
      );
    }
    return adminJson({
      ok: true,
      changed: result.changed,
      status: result.status,
    });
  } catch (error) {
    console.error(
      "[admin/submissions] failed to review suggestion:",
      error instanceof Error ? error.message : "unknown error"
    );
    return adminError(
      500,
      "update_failed",
      "We couldn't update that suggestion right now. Try again."
    );
  }
}
