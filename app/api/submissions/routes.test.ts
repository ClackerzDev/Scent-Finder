import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getUserSubmissions: vi.fn(),
  submitFragranceSuggestion: vi.fn(),
}));

vi.mock("../../../lib/auth", () => ({
  getSessionUser: mocks.getSessionUser,
}));

vi.mock("../../../lib/dal/submissions", () => ({
  getUserSubmissions: mocks.getUserSubmissions,
  submitFragranceSuggestion: mocks.submitFragranceSuggestion,
}));

import { GET, POST } from "./route";

const verifiedUser = {
  id: "user-1",
  email: "person@example.com",
  emailVerified: true,
};

const item = {
  id: 7,
  name: "Néroli Amara",
  brandName: "Maison Example",
  notesText: "Bright orange blossom.",
  status: "pending",
  createdAt: "2026-12-18T08:30:00.000Z",
  updatedAt: "2026-12-18T08:30:00.000Z",
  reviewedAt: null,
};

const validBody = {
  name: "Néroli Amara",
  brandName: "Maison Example",
  notesText: "Bright orange blossom.",
  confirmed: true,
};

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter % 250}.${Math.floor(ipCounter / 250) + 1}`;
}

function request(
  method: string,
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
  const init: RequestInit = { method, headers };
  if (options.rawBody !== undefined) {
    init.body = options.rawBody;
  } else if (options.body !== undefined) {
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    init.body = JSON.stringify(options.body);
  }
  return new Request("http://localhost:3000/api/submissions", init);
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionUser.mockResolvedValue(verifiedUser);
  mocks.getUserSubmissions.mockResolvedValue([item]);
  mocks.submitFragranceSuggestion.mockResolvedValue({ ok: true, item });
});

describe("GET /api/submissions", () => {
  it("returns only the verified session user's suggestions", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ items: [item] });
    expect(mocks.getUserSubmissions).toHaveBeenCalledWith("user-1");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("rejects signed-out and unverified callers", async () => {
    mocks.getSessionUser.mockResolvedValueOnce(null);
    const signedOut = await GET(request("GET"));
    expect(signedOut.status).toBe(401);
    expect(await json(signedOut)).toMatchObject({ error: "unauthorized" });

    mocks.getSessionUser.mockResolvedValueOnce({
      ...verifiedUser,
      emailVerified: false,
    });
    const unverified = await GET(request("GET"));
    expect(unverified.status).toBe(403);
    expect(await json(unverified)).toMatchObject({
      error: "email_not_verified",
    });
    expect(mocks.getUserSubmissions).not.toHaveBeenCalled();
  });

  it("returns 503 when auth fails and 500 when the read fails", async () => {
    mocks.getSessionUser.mockRejectedValueOnce(new Error("auth down"));
    const authFailed = await GET(request("GET"));
    expect(authFailed.status).toBe(503);

    mocks.getUserSubmissions.mockRejectedValueOnce(new Error("db down"));
    const readFailed = await GET(request("GET"));
    expect(readFailed.status).toBe(500);
    expect(await json(readFailed)).toMatchObject({ error: "read_failed" });
  });
});

describe("POST /api/submissions", () => {
  it("rejects cross-origin writes before resolving auth", async () => {
    const response = await POST(
      request("POST", {
        body: validBody,
        headers: { origin: "https://evil.example" },
      })
    );
    expect(response.status).toBe(403);
    expect(await json(response)).toMatchObject({ error: "forbidden_origin" });
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
    expect(mocks.submitFragranceSuggestion).not.toHaveBeenCalled();
  });

  it("requires a verified session", async () => {
    mocks.getSessionUser.mockResolvedValueOnce(null);
    const signedOut = await POST(request("POST", { body: validBody }));
    expect(signedOut.status).toBe(401);

    mocks.getSessionUser.mockResolvedValueOnce({
      ...verifiedUser,
      emailVerified: false,
    });
    const unverified = await POST(request("POST", { body: validBody }));
    expect(unverified.status).toBe(403);
    expect(mocks.submitFragranceSuggestion).not.toHaveBeenCalled();
  });

  it("rejects wrong content types, oversized bodies, malformed JSON, and invalid input", async () => {
    const wrongType = await POST(
      request("POST", {
        rawBody: "{}",
        headers: { "content-type": "text/plain" },
      })
    );
    expect(wrongType.status).toBe(415);

    const tooBig = await POST(
      request("POST", {
        rawBody: JSON.stringify({ ...validBody, notesText: "x".repeat(9 * 1024) }),
        headers: { "content-type": "application/json" },
      })
    );
    expect(tooBig.status).toBe(413);
    expect(await json(tooBig)).toMatchObject({ error: "payload_too_large" });

    const malformed = await POST(
      request("POST", {
        rawBody: "{not json",
        headers: { "content-type": "application/json" },
      })
    );
    expect(malformed.status).toBe(400);
    expect(await json(malformed)).toMatchObject({ error: "invalid_json" });

    const unconfirmed = await POST(
      request("POST", { body: { ...validBody, confirmed: false } })
    );
    expect(unconfirmed.status).toBe(400);
    expect(await json(unconfirmed)).toMatchObject({ error: "invalid_input" });

    const missingName = await POST(
      request("POST", { body: { ...validBody, name: "   " } })
    );
    expect(missingName.status).toBe(400);

    const unknownField = await POST(
      request("POST", { body: { ...validBody, userId: "user-2" } })
    );
    expect(unknownField.status).toBe(400);
    expect(mocks.submitFragranceSuggestion).not.toHaveBeenCalled();
  });

  it("creates a pending suggestion for the session user only", async () => {
    const response = await POST(request("POST", { body: validBody }));
    expect(response.status).toBe(201);
    expect(await json(response)).toEqual({ item });
    expect(mocks.submitFragranceSuggestion).toHaveBeenCalledTimes(1);
    expect(mocks.submitFragranceSuggestion).toHaveBeenCalledWith("user-1", {
      name: "Néroli Amara",
      brandName: "Maison Example",
      notesText: "Bright orange blossom.",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("maps missing accounts to 401 and duplicate or limit conflicts to 409", async () => {
    mocks.submitFragranceSuggestion.mockResolvedValueOnce({
      ok: false,
      code: "account_not_found",
      message: "That account no longer exists.",
    });
    const missing = await POST(request("POST", { body: validBody }));
    expect(missing.status).toBe(401);
    expect(await json(missing)).toMatchObject({ error: "unauthorized" });

    mocks.submitFragranceSuggestion.mockResolvedValueOnce({
      ok: false,
      code: "duplicate_pending",
      message: "Already pending.",
    });
    const duplicate = await POST(request("POST", { body: validBody }));
    expect(duplicate.status).toBe(409);
    expect(await json(duplicate)).toMatchObject({
      error: "duplicate_pending",
      message: "Already pending.",
    });

    mocks.submitFragranceSuggestion.mockResolvedValueOnce({
      ok: false,
      code: "pending_limit",
      message: "Too many pending.",
    });
    const limit = await POST(request("POST", { body: validBody }));
    expect(limit.status).toBe(409);
    expect(await json(limit)).toMatchObject({
      error: "pending_limit",
      message: "Too many pending.",
    });
  });

  it("returns 500 when creating fails", async () => {
    mocks.submitFragranceSuggestion.mockRejectedValueOnce(new Error("db down"));
    const response = await POST(request("POST", { body: validBody }));
    expect(response.status).toBe(500);
    expect(await json(response)).toMatchObject({ error: "create_failed" });
  });
});
