import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFeedbackRankingMap } from "@/lib/dal/feedback";
import {
  getRecommendationOptions,
  listRecommendationCandidates,
} from "@/lib/dal/recommendations";
import type { FeedbackRankingInput } from "@/lib/feedback/types";
import { recommendationRequestSchema } from "@/lib/recommendations/input";
import { recommend } from "@/lib/recommendations/score";
import { readLimitedBody } from "@/lib/security/body";
import { clientKey, isSameOrigin } from "@/lib/security/origin";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/recommendations
 *
 * Matching for the unified `/match` flow. The route writes nothing. Anonymous
 * visitors get the unchanged `rules-v2` response. If the request carries a
 * valid verified session, the user's own saved feedback is layered on top of
 * the base score; an unverified/expired session or a feedback read failure
 * quietly falls back to anonymous matching. The curated catalog is cached;
 * scoring runs per request.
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

export async function POST(request: Request): Promise<NextResponse> {
  if (
    !isSameOrigin(
      request.headers.get("origin"),
      request.headers.get("host")
    )
  ) {
    return json({ error: "forbidden_origin" }, { status: 403 });
  }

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

  // Optional personalization: only a verified session's own feedback is used.
  // Failures here must never break anonymous matching.
  let feedbackByFragranceId: ReadonlyMap<number, FeedbackRankingInput> | undefined;
  try {
    const user = await getSessionUser(request.headers);
    if (user?.emailVerified) {
      const feedback = await getFeedbackRankingMap(user.id);
      if (feedback.size > 0) feedbackByFragranceId = feedback;
    }
  } catch (error) {
    console.error(
      "[recommendations] optional feedback lookup failed:",
      error instanceof Error ? error.message : "unknown error"
    );
  }

  const [options, candidates] = await Promise.all([
    getRecommendationOptions(),
    listRecommendationCandidates(),
  ]);

  // Slugs are stable across reseeds, but an old save or a hand-crafted request
  // may name a note or family that no longer exists. Reject instead of silently
  // ignoring it: a dropped hard avoid would change the result set without the
  // user seeing it.
  const knownNotes = new Set(options.notes.map((note) => note.slug));
  const knownFamilies = new Set(options.families);
  const unknownNotes = [
    ...new Set(
      [
        ...preferences.loveNotes,
        ...preferences.likeNotes,
        ...preferences.avoidNotes,
        ...preferences.requiredNotes,
      ].filter((slug) => !knownNotes.has(slug))
    ),
  ];
  const unknownFamilies = [
    ...new Set(
      [
        ...preferences.families,
        ...preferences.avoidFamilies,
        ...preferences.requiredFamilies,
      ].filter((family) => !knownFamilies.has(family))
    ),
  ];

  if (unknownNotes.length > 0 || unknownFamilies.length > 0) {
    return json(
      {
        error:
          "Some selected notes or families are no longer in the catalog. Refresh the page and pick again.",
        unknownNotes,
        unknownFamilies,
      },
      { status: 422 }
    );
  }

  return json(recommend(candidates, preferences, feedbackByFragranceId));
}
