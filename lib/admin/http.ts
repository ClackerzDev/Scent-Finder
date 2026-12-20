import "server-only";
import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { readLimitedBody } from "../security/body";
import { clientKey, isSameOrigin } from "../security/origin";
import { rateLimit } from "../security/rate-limit";
import { resolveAdminAccess } from "./auth";
import type { AdminIdentity } from "./types";

/**
 * Shared HTTP helpers for admin mutation routes.
 *
 * Every write route checks same-origin, applies the process rate limiter, and
 * re-resolves admin access from the session and database before reading a
 * body. Responses are uncached and sniff-proof. Errors carry a stable `error`
 * code for the client and a human-readable `message`.
 */

type JsonInit = { status?: number; headers?: Record<string, string> };

export function adminJson(body: unknown, init: JsonInit = {}): NextResponse {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...init.headers,
    },
  });
}

export function adminError(
  status: number,
  error: string,
  message: string,
  extra: Record<string, unknown> = {},
  headers?: Record<string, string>
): NextResponse {
  return adminJson({ error, message, ...extra }, { status, headers });
}

export type AdminGuardResult =
  | { ok: true; admin: AdminIdentity }
  | { ok: false; response: NextResponse };

export async function guardAdminWrite(
  request: Request
): Promise<AdminGuardResult> {
  if (
    !isSameOrigin(
      request.headers.get("origin"),
      request.headers.get("host")
    )
  ) {
    return {
      ok: false,
      response: adminError(
        403,
        "forbidden_origin",
        "This request must come from Scent Match."
      ),
    };
  }

  const limit = rateLimit(clientKey(request.headers));
  if (!limit.allowed) {
    return {
      ok: false,
      response: adminError(
        429,
        "rate_limited",
        "Too many requests. Wait a moment, then try again.",
        {},
        { "Retry-After": String(limit.retryAfterSeconds) }
      ),
    };
  }

  let access;
  try {
    access = await resolveAdminAccess(request.headers);
  } catch (error) {
    console.error(
      "[admin] failed to resolve access:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      ok: false,
      response: adminError(
        503,
        "auth_unavailable",
        "Admin access is unavailable right now. Try again."
      ),
    };
  }

  if (access.status === "unauthenticated") {
    return {
      ok: false,
      response: adminError(
        401,
        "unauthorized",
        "Sign in with an admin account."
      ),
    };
  }
  if (access.status === "forbidden") {
    return {
      ok: false,
      response: adminError(403, "forbidden", "Admin access is required."),
    };
  }

  return { ok: true, admin: access.admin };
}

export type AdminJsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; response: NextResponse };

export async function readAdminJsonBody(
  request: Request,
  maxBytes: number
): Promise<AdminJsonBodyResult> {
  const contentType = (
    request.headers.get("content-type") ?? ""
  ).toLowerCase();
  if (!contentType.startsWith("application/json")) {
    return {
      ok: false,
      response: adminError(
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
      response: adminError(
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
        response: adminError(
          413,
          "payload_too_large",
          "That request body is too large."
        ),
      };
    }
    return {
      ok: false,
      response: adminError(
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
      response: adminError(
        400,
        "invalid_json",
        "Request body is not valid JSON."
      ),
    };
  }
}

export function formatZodIssues(
  error: ZodError
): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
