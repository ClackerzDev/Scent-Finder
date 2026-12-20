import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  deleteUserPreferences,
  getSavedPreferences,
  saveUserPreferences,
} from "@/lib/dal/preferences";
import { recommendationPreferencesSchema } from "@/lib/recommendations/input";
import { readLimitedBody } from "@/lib/security/body";
import { clientKey, isSameOrigin } from "@/lib/security/origin";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * Saved preference briefs for the signed-in user.
 *
 * - Every method resolves the user from the Better Auth session cookie. A user
 *   id is never read from the request body or query string.
 * - Anonymous visitors get 401 and never touch the saved-brief tables; the
 *   public matching endpoint remains stateless.
 * - Signed-in accounts must have a verified email (403 otherwise). This is
 *   checked on every method so an unverified session cannot read, write, or
 *   delete a saved brief even if its UI is bypassed.
 * - The request and response use the same canonical `RecommendationPreferences`
 *   shape as `/match` and `/api/recommendations`.
 */

const MAX_BODY_BYTES = 8 * 1024;

function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {}
): NextResponse {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...init.headers,
    },
  });
}

function checkOrigin(request: Request): NextResponse | null {
  if (
    !isSameOrigin(
      request.headers.get("origin"),
      request.headers.get("host")
    )
  ) {
    return json({ error: "forbidden_origin" }, { status: 403 });
  }
  return null;
}

function checkRateLimit(request: Request): NextResponse | null {
  const limit = rateLimit(clientKey(request.headers));
  if (!limit.allowed) {
    return json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }
  return null;
}

export async function GET(request: Request): Promise<NextResponse> {
  const limited = checkRateLimit(request);
  if (limited) return limited;

  let user;
  try {
    user = await getSessionUser(request.headers);
  } catch (error) {
    console.error(
      "[preferences] failed to resolve session:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "auth_unavailable" }, { status: 503 });
  }

  if (!user) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  if (!user.emailVerified) {
    return json({ error: "email_not_verified" }, { status: 403 });
  }

  try {
    const saved = await getSavedPreferences(user.id);
    return json({ saved, user: { email: user.email } });
  } catch (error) {
    console.error(
      "[preferences] failed to read saved brief:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "read_failed" }, { status: 500 });
  }
}

export async function PUT(request: Request): Promise<NextResponse> {
  const originError = checkOrigin(request);
  if (originError) return originError;

  const limited = checkRateLimit(request);
  if (limited) return limited;

  let user;
  try {
    user = await getSessionUser(request.headers);
  } catch (error) {
    console.error(
      "[preferences] failed to resolve session:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "auth_unavailable" }, { status: 503 });
  }

  if (!user) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  if (!user.emailVerified) {
    return json({ error: "email_not_verified" }, { status: 403 });
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    return json(
      { error: "Send the preferences as JSON." },
      { status: 415 }
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json(
      { error: "Preferences payload is too large." },
      { status: 413 }
    );
  }

  let raw: string;
  try {
    raw = await readLimitedBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof Error && error.message === "payload_too_large") {
      return json(
        { error: "Preferences payload is too large." },
        { status: 413 }
      );
    }
    return json({ error: "Could not read the request body." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Request body is not valid JSON." }, { status: 400 });
  }

  const parsed = recommendationPreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Those preferences do not look right.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  try {
    const result = await saveUserPreferences(user.id, parsed.data);
    if (!result.ok) {
      return json(
        {
          error:
            "Some selected notes, families, or occasions are no longer in the catalog. Refresh the page and pick again.",
          unknownNotes: result.unknownNotes,
          unknownFamilies: result.unknownFamilies,
          unknownOccasions: result.unknownOccasions,
        },
        { status: 422 }
      );
    }
    return json({ saved: result.saved });
  } catch (error) {
    console.error(
      "[preferences] failed to save brief:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "save_failed" }, { status: 500 });
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  const originError = checkOrigin(request);
  if (originError) return originError;

  const limited = checkRateLimit(request);
  if (limited) return limited;

  let user;
  try {
    user = await getSessionUser(request.headers);
  } catch (error) {
    console.error(
      "[preferences] failed to resolve session:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "auth_unavailable" }, { status: 503 });
  }

  if (!user) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  if (!user.emailVerified) {
    return json({ error: "email_not_verified" }, { status: 403 });
  }

  try {
    await deleteUserPreferences(user.id);
    return json({ ok: true });
  } catch (error) {
    console.error(
      "[preferences] failed to delete brief:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "delete_failed" }, { status: 500 });
  }
}
