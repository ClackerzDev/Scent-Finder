import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveAdminAccess: vi.fn(),
  getDb: vi.fn(),
  applyAdminSubmissionAction: vi.fn(),
}));

vi.mock("@/lib/admin/auth", () => ({
  resolveAdminAccess: mocks.resolveAdminAccess,
}));

vi.mock("@/lib/db/client", () => ({
  getDb: mocks.getDb,
}));

vi.mock("@/lib/admin/submissions-dal", () => ({
  applyAdminSubmissionAction: mocks.applyAdminSubmissionAction,
}));

import { PATCH } from "./submissions/[id]/route";

const admin = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin",
};
const fakeDb = { kind: "fake-db" };

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter % 240}.${Math.floor(ipCounter / 240) + 1}`;
}

function request(
  options: {
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
  } = {}
): Request {
  const headers = new Headers({
    host: "localhost:3000",
    origin: "http://localhost:3000",
    "x-forwarded-for": nextIp(),
    ...(options.headers ?? {}),
  });
  const init: RequestInit = { method: "PATCH", headers };
  if (options.rawBody !== undefined) {
    init.body = options.rawBody;
  } else if (options.body !== undefined) {
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    init.body = JSON.stringify(options.body);
  }
  return new Request("http://localhost:3000/api/admin/submissions/1", init);
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveAdminAccess.mockResolvedValue({ status: "ok", admin });
  mocks.getDb.mockResolvedValue(fakeDb);
  mocks.applyAdminSubmissionAction.mockResolvedValue({
    ok: true,
    changed: true,
    status: "approved",
  });
});

describe("admin submissions write guard", () => {
  it("rejects cross-origin writes before resolving auth", async () => {
    const response = await PATCH(
      request({
        body: { action: "approve" },
        headers: { origin: "https://evil.example" },
      }),
      params("5")
    );
    expect(response.status).toBe(403);
    expect(await json(response)).toMatchObject({ error: "forbidden_origin" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.resolveAdminAccess).not.toHaveBeenCalled();
    expect(mocks.applyAdminSubmissionAction).not.toHaveBeenCalled();
  });

  it("returns 401 for signed-out callers and 403 for non-admin members", async () => {
    mocks.resolveAdminAccess.mockResolvedValueOnce({ status: "unauthenticated" });
    const signedOut = await PATCH(
      request({ body: { action: "approve" } }),
      params("5")
    );
    expect(signedOut.status).toBe(401);
    expect(await json(signedOut)).toMatchObject({ error: "unauthorized" });

    mocks.resolveAdminAccess.mockResolvedValueOnce({ status: "forbidden" });
    const forbidden = await PATCH(
      request({ body: { action: "approve" } }),
      params("5")
    );
    expect(forbidden.status).toBe(403);
    expect(await json(forbidden)).toMatchObject({ error: "forbidden" });
    expect(mocks.applyAdminSubmissionAction).not.toHaveBeenCalled();
  });

  it("returns 503 when auth resolution throws", async () => {
    mocks.resolveAdminAccess.mockRejectedValueOnce(new Error("db down"));
    const response = await PATCH(
      request({ body: { action: "approve" } }),
      params("5")
    );
    expect(response.status).toBe(503);
    expect(await json(response)).toMatchObject({ error: "auth_unavailable" });
  });

  it("rate limits repeated writes from one client key", async () => {
    const clientIp = "203.0.113.201";
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const response = await PATCH(
        request({
          body: { action: "approve" },
          headers: { "x-forwarded-for": clientIp },
        }),
        params("5")
      );
      expect(response.status).toBe(200);
    }
    const limited = await PATCH(
      request({
        body: { action: "approve" },
        headers: { "x-forwarded-for": clientIp },
      }),
      params("5")
    );
    expect(limited.status).toBe(429);
    expect(await json(limited)).toMatchObject({ error: "rate_limited" });
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
  });
});

describe("PATCH /api/admin/submissions/[id]", () => {
  it("rejects invalid ids, content types, oversized bodies, malformed JSON, and invalid input", async () => {
    for (const badId of ["0", "-1", "abc", "1.5", "01"]) {
      const response = await PATCH(
        request({ body: { action: "approve" } }),
        params(badId)
      );
      expect(response.status).toBe(400);
      expect(await json(response)).toMatchObject({ error: "invalid_id" });
    }

    const wrongType = await PATCH(
      request({ rawBody: "{}", headers: { "content-type": "text/plain" } }),
      params("5")
    );
    expect(wrongType.status).toBe(415);

    const tooBig = await PATCH(
      request({
        rawBody: JSON.stringify({
          action: "approve",
          reviewNote: "x".repeat(5 * 1024),
        }),
        headers: { "content-type": "application/json" },
      }),
      params("5")
    );
    expect(tooBig.status).toBe(413);
    expect(await json(tooBig)).toMatchObject({ error: "payload_too_large" });

    const malformed = await PATCH(
      request({
        rawBody: "{not-json",
        headers: { "content-type": "application/json" },
      }),
      params("5")
    );
    expect(malformed.status).toBe(400);
    expect(await json(malformed)).toMatchObject({ error: "invalid_json" });

    const badAction = await PATCH(
      request({ body: { action: "delete" } }),
      params("5")
    );
    expect(badAction.status).toBe(400);
    expect(await json(badAction)).toMatchObject({ error: "invalid_input" });

    const longNote = await PATCH(
      request({ body: { action: "reject", reviewNote: "x".repeat(501) } }),
      params("5")
    );
    expect(longNote.status).toBe(400);

    const unknownField = await PATCH(
      request({ body: { action: "approve", status: "rejected" } }),
      params("5")
    );
    expect(unknownField.status).toBe(400);
    expect(mocks.applyAdminSubmissionAction).not.toHaveBeenCalled();
  });

  it("applies the decision with the re-read admin identity", async () => {
    const response = await PATCH(
      request({
        body: { action: "approve", reviewNote: "  Looks good.  " },
      }),
      params("5")
    );
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({
      ok: true,
      changed: true,
      status: "approved",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.applyAdminSubmissionAction).toHaveBeenCalledTimes(1);
    expect(mocks.applyAdminSubmissionAction).toHaveBeenCalledWith(
      fakeDb,
      { id: admin.id, email: admin.email },
      5,
      { action: "approve", reviewNote: "Looks good." }
    );
  });

  it("maps not_found to 404, already_reviewed to 409, and failures to 500", async () => {
    mocks.applyAdminSubmissionAction.mockResolvedValueOnce({
      ok: false,
      code: "not_found",
      message: "That suggestion no longer exists.",
    });
    const missing = await PATCH(
      request({ body: { action: "reject" } }),
      params("5")
    );
    expect(missing.status).toBe(404);
    expect(await json(missing)).toMatchObject({
      error: "not_found",
      message: "That suggestion no longer exists.",
    });

    mocks.applyAdminSubmissionAction.mockResolvedValueOnce({
      ok: false,
      code: "already_reviewed",
      message: "Already reviewed.",
    });
    const conflict = await PATCH(
      request({ body: { action: "approve" } }),
      params("5")
    );
    expect(conflict.status).toBe(409);
    expect(await json(conflict)).toMatchObject({
      error: "already_reviewed",
      message: "Already reviewed.",
    });

    mocks.applyAdminSubmissionAction.mockRejectedValueOnce(new Error("db down"));
    const failed = await PATCH(
      request({ body: { action: "approve" } }),
      params("5")
    );
    expect(failed.status).toBe(500);
    expect(await json(failed)).toMatchObject({ error: "update_failed" });
  });
});
