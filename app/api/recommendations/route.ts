import { NextResponse } from "next/server";
import {
  getRecommendationOptions,
  listRecommendationCandidates,
} from "@/lib/dal/recommendations";
import { recommendationRequestSchema } from "@/lib/recommendations/input";
import { recommend } from "@/lib/recommendations/score";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/recommendations
 *
 * Anonymous, stateless matching for the unified `/match` flow. Reads no cookies
 * and writes nothing, so it is safe to serve to signed-out visitors. The curated
 * catalog is cached; scoring runs per request.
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

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}

async function readBody(request: Request, limit: number): Promise<string> {
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error("payload_too_large");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients such as curl.

  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    request.headers.get("host");

  if (!host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) {
    return json({ error: "forbidden_origin" }, { status: 403 });
  }

  const limit = rateLimit(clientKey(request));
  if (!limit.allowed) {
    return json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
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
    raw = await readBody(request, MAX_BODY_BYTES);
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

  const parsed = recommendationRequestSchema.safeParse(body);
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

  const preferences = parsed.data;

  const [options, candidates] = await Promise.all([
    getRecommendationOptions(),
    listRecommendationCandidates(),
  ]);

  // Slugs are stable across reseeds, but an old save or a hand-crafted request
  // may name a note that no longer exists. Reject instead of silently ignoring
  // it, because a silently dropped allergy would be unsafe.
  const knownNotes = new Set(options.notes.map((note) => note.slug));
  const unknownNotes = [
    ...new Set(
      [
        ...preferences.loveNotes,
        ...preferences.likeNotes,
        ...preferences.avoidNotes,
        ...preferences.allergyNotes,
        ...preferences.requiredNotes,
      ].filter((slug) => !knownNotes.has(slug))
    ),
  ];

  if (unknownNotes.length > 0) {
    return json(
      {
        error:
          "Some selected notes are no longer in the catalog. Refresh the page and pick again.",
        unknownNotes,
      },
      { status: 422 }
    );
  }

  return json(recommend(candidates, preferences));
}
