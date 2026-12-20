import type {
  SubmissionInput,
  SubmissionStatus,
  UserSubmissionItem,
} from "./types";

/**
 * Browser-side fetch helpers for `/api/submissions` (the signed-in member's own
 * suggestions). Admin moderation uses `lib/admin/client.ts` instead.
 */

export type SubmissionApiFailure = {
  ok: false;
  status: number;
  code: string;
  message: string;
};

export type SubmissionApiResult<T> =
  | { ok: true; data: T }
  | SubmissionApiFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStatus(value: unknown): value is SubmissionStatus {
  return value === "pending" || value === "approved" || value === "rejected";
}

function parseSubmissionItem(value: unknown): UserSubmissionItem | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "number" ||
    typeof value.name !== "string" ||
    typeof value.brandName !== "string" ||
    !(typeof value.notesText === "string" || value.notesText === null) ||
    !isStatus(value.status) ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string" ||
    !(typeof value.reviewedAt === "string" || value.reviewedAt === null)
  ) {
    return null;
  }
  return {
    id: value.id,
    name: value.name,
    brandName: value.brandName,
    notesText: value.notesText,
    status: value.status,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    reviewedAt: value.reviewedAt,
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
): Promise<SubmissionApiFailure> {
  const payload = await readJson(response);
  const record = isRecord(payload) ? payload : {};
  return {
    ok: false,
    status: response.status,
    code: typeof record.error === "string" ? record.error : "request_failed",
    message: typeof record.message === "string" ? record.message : "",
  };
}

export function submissionFailureMessage(
  failure: SubmissionApiFailure,
  fallback: string
): string {
  if (failure.code === "unauthorized") {
    return "Your session has ended. Sign in again to suggest a fragrance.";
  }
  if (failure.code === "email_not_verified") {
    return "Verify your email address before suggesting a fragrance.";
  }
  if (failure.code === "rate_limited" || failure.status === 429) {
    return "Too many requests. Wait a moment, then try again.";
  }
  if (failure.message) return failure.message;
  return fallback;
}

export async function fetchSubmissions(options?: {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<SubmissionApiResult<UserSubmissionItem[]>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl("/api/submissions", {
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
    const items: UserSubmissionItem[] = [];
    for (const raw of payload.items) {
      const item = parseSubmissionItem(raw);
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

export async function postSubmission(
  input: SubmissionInput,
  options?: { fetchImpl?: typeof fetch }
): Promise<SubmissionApiResult<UserSubmissionItem>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl("/api/submissions", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) return failureFromResponse(response);
    const payload = await readJson(response);
    const item = isRecord(payload) ? parseSubmissionItem(payload.item) : null;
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
