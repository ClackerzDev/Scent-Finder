import "server-only";
import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "../auth";
import { readLimitedBody } from "./body";
import { clientKey, isSameOrigin } from "./origin";
import { rateLimit } from "./rate-limit";

/**
 * Shared HTTP guards for signed-in member write/read routes (feedback and
 * fragrance suggestions). Mirrors `/api/preferences`: same-origin on writes,
 * per-client rate limit, verified session required, uncached sniff-proof JSON,
 * and a bounded request body.
 */

type JsonInit = { status?: number; headers?: Record<string, string> };

export function accountJson(
  body: unknown,
  init: JsonInit = {}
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

export function accountError(
  status: number,
  error: string,
  message?: string,
  extra: Record<string, unknown> = {},
  headers?: Record<string, string>
): NextResponse {
  return accountJson(
    { error, ...(message ? { message } : {}), ...extra },
    { status, headers }
  );
}

export function guardAccountOrigin(request: Request): NextResponse | null {
  if (
    !isSameOrigin(
      request.headers.get("origin"),
      request.headers.get("host")
    )
  ) {
    return accountError(
      403,
      "forbidden_origin",
      "This request must come from Scent Match."
    );
  }
  return null;
}

export function guardAccountRateLimit(request: Request): NextResponse | null {
  const limit = rateLimit(clientKey(request.headers));
  if (!limit.allowed) {
    return accountError(
      429,
      "rate_limited",
      "Too many requests. Wait a moment, then try again.",
      {},
      { "Retry-After": String(limit.retryAfterSeconds) }
    );
  }
  return null;
}

export type VerifiedUserResult =
  | { ok: true; user: SessionUser }
  | { ok: false; response: NextResponse };

export async function guardVerifiedUser(
  request: Request
): Promise<VerifiedUserResult> {
  let user;
  try {
    user = await getSessionUser(request.headers);
  } catch (error) {
    console.error(
      "[account-api] failed to resolve session:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      ok: false,
      response: accountError(
        503,
        "auth_unavailable",
        "Sign-in is unavailable right now. Try again."
      ),
    };
  }

  if (!user) {
    return {
      ok: false,
      response: accountError(
        401,
        "unauthorized",
        "Sign in to continue."
      ),
    };
  }
  if (!user.emailVerified) {
    return {
      ok: false,
      response: accountError(
        403,
        "email_not_verified",
        "Verify your email address to continue."
      ),
    };
  }

  return { ok: true, user };
}

export type AccountJsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; response: NextResponse };

export async function readAccountJsonBody(
  request: Request,
  maxBytes: number
): Promise<AccountJsonBodyResult> {
  const contentType = (
    request.headers.get("content-type") ?? ""
  ).toLowerCase();
  if (!contentType.startsWith("application/json")) {
    return {
      ok: false,
      response: accountError(
        415,
        "unsupported_media_type",
        "Send the request body as JSON."
      ),
    };
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      ok: false,
      response: accountError(
        413,
        "payload_too_large",
        "That request body is too large."
      ),
    };
  }

  let raw: string;
  try {
    raw = await readLimitedBody(request, maxBytes);
  } catch (error) {
    if (error instanceof Error && error.message === "payload_too_large") {
      return {
        ok: false,
        response: accountError(
          413,
          "payload_too_large",
          "That request body is too large."
        ),
      };
    }
    return {
      ok: false,
      response: accountError(
        400,
        "invalid_body",
        "Could not read the request body."
      ),
    };
  }

  try {
    return { ok: true, body: JSON.parse(raw) as unknown };
  } catch {
    return {
      ok: false,
      response: accountError(
        400,
        "invalid_json",
        "Request body is not valid JSON."
      ),
    };
  }
}
