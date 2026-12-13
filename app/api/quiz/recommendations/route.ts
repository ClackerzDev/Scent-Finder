import { listMatchCatalog } from "@/lib/dal/catalog";
import {
  preferencesSchema,
  type Preferences,
} from "@/lib/matching/preferences";
import {
  recommend,
  UnknownPreferenceError,
} from "@/lib/matching/scoring";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/quiz/recommendations
 *
 * Backs the four-step `/quiz`. This is a separate contract from
 * `/api/recommendations` (which backs `/match`): the quiz treats avoided notes
 * and families as hard exclusions and has no allergy field. Keep both engines
 * isolated until they are deliberately unified.
 */

const MAX_BODY_BYTES = 8 * 1024;

function json(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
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

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) {
    return json({ error: "forbidden_origin" }, 403);
  }

  const limit = rateLimit(clientKey(request));
  if (!limit.allowed) {
    return json(
      { error: "rate_limited" },
      429,
      { "Retry-After": String(limit.retryAfterSeconds) }
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return json({ error: "unsupported_media_type" }, 415);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ error: "payload_too_large" }, 413);
  }

  let raw: string;
  try {
    raw = await readBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof Error && error.message === "payload_too_large") {
      return json({ error: "payload_too_large" }, 413);
    }
    return json({ error: "invalid_body" }, 400);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const parsed = preferencesSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return json({ error: "invalid_preferences" }, 400);
  }

  const preferences: Preferences = parsed.data;

  try {
    const catalog = await listMatchCatalog();
    const result = recommend(catalog, preferences);
    return json(result, 200);
  } catch (error) {
    if (error instanceof UnknownPreferenceError) {
      return json({ error: "unknown_preference" }, 400);
    }
    console.error(
      "Recommendation request failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    return json({ error: "recommendation_failed" }, 500);
  }
}
