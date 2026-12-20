import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { buildAccountExport } from "@/lib/dal/account-export";
import { getDb } from "@/lib/db/client";
import { clientKey } from "@/lib/security/origin";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * GET /api/account/export
 *
 * Downloads the signed-in, verified user's own account metadata and saved
 * brief as a JSON attachment. The user id comes only from the session; nothing
 * from the query string or body selects an account. The response is uncached
 * and never includes credentials, sessions, tokens, or other account data.
 */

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

export async function GET(request: Request): Promise<NextResponse> {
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

  let user;
  try {
    user = await getSessionUser(request.headers);
  } catch (error) {
    console.error(
      "[account/export] failed to resolve session:",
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
    const db = await getDb();
    const payload = await buildAccountExport(db, user.id, new Date());
    if (!payload) {
      // The account was deleted after the session was resolved.
      return json({ error: "unauthorized" }, { status: 401 });
    }

    const filename = `scent-match-account-export-${payload.exportedAt.slice(0, 10)}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(
      "[account/export] failed to build export:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "export_failed" }, { status: 500 });
  }
}
