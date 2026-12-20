import {
  getUserSubmissions,
  submitFragranceSuggestion,
} from "@/lib/dal/submissions";
import { submissionInputSchema } from "@/lib/submissions/types";
import {
  accountError,
  accountJson,
  guardAccountOrigin,
  guardAccountRateLimit,
  guardVerifiedUser,
  readAccountJsonBody,
} from "@/lib/security/account-api";

/**
 * GET/POST /api/submissions
 *
 * Signed-in, verified members can list their own fragrance suggestions and
 * create a new pending suggestion. Ownership comes only from the session;
 * admin moderation lives under `/api/admin/submissions/[id]`.
 */

const MAX_BODY_BYTES = 8 * 1024;

export async function GET(request: Request): Promise<Response> {
  const limited = guardAccountRateLimit(request);
  if (limited) return limited;

  const guard = await guardVerifiedUser(request);
  if (!guard.ok) return guard.response;

  try {
    const items = await getUserSubmissions(guard.user.id);
    return accountJson({ items });
  } catch (error) {
    console.error(
      "[submissions] failed to read submissions:",
      error instanceof Error ? error.message : "unknown error"
    );
    return accountError(
      500,
      "read_failed",
      "We couldn't load your suggestions right now. Try again."
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const originError = guardAccountOrigin(request);
  if (originError) return originError;

  const limited = guardAccountRateLimit(request);
  if (limited) return limited;

  const guard = await guardVerifiedUser(request);
  if (!guard.ok) return guard.response;

  const bodyResult = await readAccountJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = submissionInputSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return accountError(
      400,
      "invalid_input",
      parsed.error.issues[0]?.message ?? "Check your suggestion and try again.",
      {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      }
    );
  }

  try {
    const result = await submitFragranceSuggestion(guard.user.id, {
      name: parsed.data.name,
      brandName: parsed.data.brandName,
      notesText: parsed.data.notesText,
    });

    if (!result.ok) {
      if (result.code === "account_not_found") {
        return accountError(
          401,
          "unauthorized",
          "Sign in again to suggest a fragrance."
        );
      }
      return accountError(409, result.code, result.message);
    }

    return accountJson({ item: result.item }, { status: 201 });
  } catch (error) {
    console.error(
      "[submissions] failed to create submission:",
      error instanceof Error ? error.message : "unknown error"
    );
    return accountError(
      500,
      "create_failed",
      "We couldn't save your suggestion right now. Try again."
    );
  }
}
