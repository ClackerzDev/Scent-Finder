import { deleteUserFeedback, saveUserFeedback } from "@/lib/dal/feedback";
import { fragranceFeedbackInputSchema } from "@/lib/feedback/types";
import {
  accountError,
  accountJson,
  guardAccountOrigin,
  guardAccountRateLimit,
  guardVerifiedUser,
  readAccountJsonBody,
} from "@/lib/security/account-api";

/**
 * PUT/DELETE /api/feedback/[slug]
 *
 * Upserts or clears the signed-in, verified user's feedback for one published
 * fragrance. The user id comes only from the session; the slug selects the
 * fragrance and cannot select another user's rows.
 */

const MAX_BODY_BYTES = 2 * 1024;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Params = { params: Promise<{ slug: string }> };

function parseSlug(raw: string): string | null {
  return raw.length > 0 && raw.length <= 120 && SLUG_PATTERN.test(raw)
    ? raw
    : null;
}

export async function PUT(
  request: Request,
  { params }: Params
): Promise<Response> {
  const originError = guardAccountOrigin(request);
  if (originError) return originError;

  const limited = guardAccountRateLimit(request);
  if (limited) return limited;

  const guard = await guardVerifiedUser(request);
  if (!guard.ok) return guard.response;

  const { slug: rawSlug } = await params;
  const slug = parseSlug(rawSlug);
  if (!slug) {
    return accountError(
      404,
      "fragrance_not_found",
      "That fragrance is no longer in the catalog."
    );
  }

  const bodyResult = await readAccountJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = fragranceFeedbackInputSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return accountError(
      400,
      "invalid_input",
      parsed.error.issues[0]?.message ?? "Those feedback choices are not valid.",
      {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      }
    );
  }

  try {
    const result = await saveUserFeedback(guard.user.id, slug, parsed.data);
    if (!result.ok) {
      return accountError(
        404,
        "fragrance_not_found",
        "That fragrance is no longer in the catalog."
      );
    }
    return accountJson({ item: result.item });
  } catch (error) {
    console.error(
      "[feedback] failed to save feedback:",
      error instanceof Error ? error.message : "unknown error"
    );
    return accountError(
      500,
      "save_failed",
      "We couldn't save your feedback right now. Try again."
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: Params
): Promise<Response> {
  const originError = guardAccountOrigin(request);
  if (originError) return originError;

  const limited = guardAccountRateLimit(request);
  if (limited) return limited;

  const guard = await guardVerifiedUser(request);
  if (!guard.ok) return guard.response;

  const { slug: rawSlug } = await params;
  const slug = parseSlug(rawSlug);
  if (!slug) {
    return accountError(
      404,
      "fragrance_not_found",
      "That fragrance is no longer in the catalog."
    );
  }

  try {
    const removed = await deleteUserFeedback(guard.user.id, slug);
    return accountJson({ ok: true, removed });
  } catch (error) {
    console.error(
      "[feedback] failed to delete feedback:",
      error instanceof Error ? error.message : "unknown error"
    );
    return accountError(
      500,
      "delete_failed",
      "We couldn't remove your feedback right now. Try again."
    );
  }
}
