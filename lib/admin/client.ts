/**
 * Browser-side fetch helper for admin mutation routes.
 *
 * Parses the stable `{ error, message, issues }` shape returned by the admin
 * APIs so tables and forms can show the server's exact validation message.
 */

export interface AdminApiIssue {
  path: string;
  message: string;
}

export interface AdminApiError {
  status: number;
  code: string | null;
  message: string;
  issues: AdminApiIssue[];
}

export type AdminApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AdminApiError };

function fallbackMessage(status: number): string {
  if (status === 401) return "Sign in with an admin account and try again.";
  if (status === 403) return "Admin access is required for that action.";
  if (status === 429) return "Too many requests. Wait a moment, then try again.";
  if (status >= 500) return "The server couldn't finish that request. Try again.";
  return "That request could not be completed.";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function parseIssues(value: unknown): AdminApiIssue[] {
  if (!Array.isArray(value)) return [];
  const issues: AdminApiIssue[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record) continue;
    const path = typeof record.path === "string" ? record.path : "";
    const message = typeof record.message === "string" ? record.message : "";
    if (message) issues.push({ path, message });
  }
  return issues;
}

export async function sendAdminJson<T = unknown>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown
): Promise<AdminApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers:
        body === undefined
          ? { Accept: "application/json" }
          : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      error: {
        status: 0,
        code: "network_error",
        message:
          "We couldn't reach the server. Check your connection and try again.",
        issues: [],
      },
    };
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const record = asRecord(payload);
    return {
      ok: false,
      error: {
        status: response.status,
        code: typeof record?.error === "string" ? record.error : null,
        message:
          typeof record?.message === "string" && record.message.length > 0
            ? record.message
            : fallbackMessage(response.status),
        issues: parseIssues(record?.issues),
      },
    };
  }

  return { ok: true, data: payload as T };
}
