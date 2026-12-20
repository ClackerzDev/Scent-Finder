import { getUserFeedback } from "@/lib/dal/feedback";
import {
  accountError,
  accountJson,
  guardAccountRateLimit,
  guardVerifiedUser,
} from "@/lib/security/account-api";

/**
 * GET /api/feedback
 *
 * Returns the signed-in, verified user's own fragrance feedback list. The user
 * id comes only from the session cookie; anonymous callers get 401 and
 * unverified accounts get 403.
 */

export async function GET(request: Request): Promise<Response> {
  const limited = guardAccountRateLimit(request);
  if (limited) return limited;

  const guard = await guardVerifiedUser(request);
  if (!guard.ok) return guard.response;

  try {
    const items = await getUserFeedback(guard.user.id);
    return accountJson({ items });
  } catch (error) {
    console.error(
      "[feedback] failed to read feedback:",
      error instanceof Error ? error.message : "unknown error"
    );
    return accountError(
      500,
      "read_failed",
      "We couldn't load your feedback right now. Try again."
    );
  }
}
