import { NextResponse } from "next/server";
import {
  getRecommendationOptions,
  listRecommendationCandidates,
} from "@/lib/dal/recommendations";
import { recommendationRequestSchema } from "@/lib/recommendations/input";
import { recommend } from "@/lib/recommendations/score";

/**
 * POST /api/recommendations
 *
 * Anonymous, stateless matching. Reads no cookies and writes nothing, so it is
 * safe to serve to signed-out visitors. The curated catalog is cached; the
 * scoring itself runs per request.
 */

const MAX_BODY_BYTES = 32 * 1024;

function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {}
) {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: {
      "Cache-Control": "no-store",
      ...init.headers,
    },
  });
}

export async function POST(request: Request) {
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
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
    raw = await request.text();
  } catch {
    return json({ error: "Could not read the request body." }, { status: 400 });
  }

  // Content-Length can lie or be absent; check the bytes we actually received.
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return json(
      { error: "Preferences payload is too large." },
      { status: 413 }
    );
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

  // Slugs are stable across reseeds, but an old saved quiz or a hand-crafted
  // request may name a note that no longer exists. Reject instead of silently
  // ignoring it, because a silently dropped allergy would be unsafe.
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
