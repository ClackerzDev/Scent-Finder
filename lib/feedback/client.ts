import {
  FEEDBACK_SENTIMENTS,
  fragranceFeedbackInputSchema,
  type FragranceFeedbackInput,
  type FragranceFeedbackItem,
} from "./types";

/**
 * Browser-side fetch helpers for `/api/feedback`. Parses the server's stable
 * `{ error, message }` failures and validates the response item before UI
 * state accepts it.
 */

export type FeedbackApiFailure = {
  ok: false;
  status: number;
  code: string;
  message: string;
};

export type FeedbackApiResult<T> =
  | { ok: true; data: T }
  | FeedbackApiFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseFeedbackItem(value: unknown): FragranceFeedbackItem | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.fragranceId !== "number" ||
    typeof value.slug !== "string" ||
    typeof value.name !== "string" ||
    typeof value.brand !== "string" ||
    typeof value.updatedAt !== "string"
  ) {
    return null;
  }
  const parsed = fragranceFeedbackInputSchema.safeParse({
    wishlist: value.wishlist,
    tried: value.tried,
    owned: value.owned,
    sentiment: value.sentiment,
  });
  if (!parsed.success) return null;
  return {
    fragranceId: value.fragranceId,
    slug: value.slug,
    name: value.name,
    brand: value.brand,
    wishlist: parsed.data.wishlist,
    tried: parsed.data.tried,
    owned: parsed.data.owned,
    sentiment: parsed.data.sentiment,
    updatedAt: value.updatedAt,
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function failureFromResponse(
  response: Response
): Promise<FeedbackApiFailure> {
  const payload = await readJson(response);
  const record = isRecord(payload) ? payload : {};
  return {
    ok: false,
    status: response.status,
    code: typeof record.error === "string" ? record.error : "request_failed",
    message: typeof record.message === "string" ? record.message : "",
  };
}

export function feedbackFailureMessage(
  failure: FeedbackApiFailure,
  fallback: string
): string {
  if (failure.code === "unauthorized") {
    return "Your session has ended. Sign in again to update feedback.";
  }
  if (failure.code === "email_not_verified") {
    return "Verify your email address before saving feedback.";
  }
  if (failure.code === "rate_limited" || failure.status === 429) {
    return "Too many requests. Wait a moment, then try again.";
  }
  if (failure.code === "fragrance_not_found") {
    return "That fragrance is no longer in the catalog.";
  }
  if (failure.message) return failure.message;
  return fallback;
}

export async function fetchFeedback(options?: {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<FeedbackApiResult<FragranceFeedbackItem[]>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl("/api/feedback", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options?.signal,
    });
    if (!response.ok) return failureFromResponse(response);
    const payload = await readJson(response);
    if (!isRecord(payload) || !Array.isArray(payload.items)) {
      return {
        ok: false,
        status: response.status,
        code: "invalid_response",
        message: "",
      };
    }
    const items: FragranceFeedbackItem[] = [];
    for (const raw of payload.items) {
      const item = parseFeedbackItem(raw);
      if (!item) {
        return {
          ok: false,
          status: response.status,
          code: "invalid_response",
          message: "",
        };
      }
      items.push(item);
    }
    return { ok: true, data: items };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, status: 0, code: "aborted", message: "" };
    }
    return { ok: false, status: 0, code: "network", message: "" };
  }
}

export async function putFeedback(
  slug: string,
  input: FragranceFeedbackInput,
  options?: { fetchImpl?: typeof fetch }
): Promise<FeedbackApiResult<FragranceFeedbackItem>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `/api/feedback/${encodeURIComponent(slug)}`,
      {
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }
    );
    if (!response.ok) return failureFromResponse(response);
    const payload = await readJson(response);
    const item = isRecord(payload) ? parseFeedbackItem(payload.item) : null;
    if (!item) {
      return {
        ok: false,
        status: response.status,
        code: "invalid_response",
        message: "",
      };
    }
    return { ok: true, data: item };
  } catch {
    return { ok: false, status: 0, code: "network", message: "" };
  }
}

export async function deleteFeedback(
  slug: string,
  options?: { fetchImpl?: typeof fetch }
): Promise<FeedbackApiResult<{ removed: boolean }>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `/api/feedback/${encodeURIComponent(slug)}`,
      {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      }
    );
    if (!response.ok) return failureFromResponse(response);
    const payload = await readJson(response);
    if (!isRecord(payload) || payload.ok !== true) {
      return {
        ok: false,
        status: response.status,
        code: "invalid_response",
        message: "",
      };
    }
    return { ok: true, data: { removed: payload.removed === true } };
  } catch {
    return { ok: false, status: 0, code: "network", message: "" };
  }
}

export function isFeedbackSentiment(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (FEEDBACK_SENTIMENTS as readonly string[]).includes(value)
  );
}
