import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recommendationPreferencesSchema } from "../../../lib/recommendations/input";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getSavedPreferences: vi.fn(),
  saveUserPreferences: vi.fn(),
  deleteUserPreferences: vi.fn(),
}));

vi.mock("../../../lib/auth", () => ({
  getSessionUser: mocks.getSessionUser,
}));

vi.mock("../../../lib/dal/preferences", () => ({
  getSavedPreferences: mocks.getSavedPreferences,
  saveUserPreferences: mocks.saveUserPreferences,
  deleteUserPreferences: mocks.deleteUserPreferences,
}));

import { DELETE, GET, PUT } from "./route";

const preferences = recommendationPreferencesSchema.parse({
  loveNotes: ["vanilla"],
  avoidNotes: ["oud"],
  families: ["Floral"],
  budgetPhp: 15000,
  season: "warm",
});

const saved = {
  preferences,
  updatedAt: "2026-12-16T10:00:00.000Z",
};

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter}`;
}

function request(
  method: string,
  options: {
    body?: unknown;
    headers?: Record<string, string>;
    rawBody?: string;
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
  return new Request("http://localhost:3000/api/preferences", init);
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionUser.mockResolvedValue({
    id: "user-1",
    email: "person@example.com",
    emailVerified: true,
  });
  mocks.getSavedPreferences.mockResolvedValue(saved);
  mocks.saveUserPreferences.mockResolvedValue({ ok: true, saved });
  mocks.deleteUserPreferences.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/preferences", () => {
  it("returns 401 when signed out and never touches the DAL", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const response = await GET(request("GET"));
    expect(response.status).toBe(401);
    expect(await readJson(response)).toEqual({ error: "unauthorized" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getSavedPreferences).not.toHaveBeenCalled();
  });

  it("returns 403 for an unverified session and never touches the DAL", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      email: "person@example.com",
      emailVerified: false,
    });
    const response = await GET(request("GET"));
    expect(response.status).toBe(403);
    expect(await readJson(response)).toEqual({
      error: "email_not_verified",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getSavedPreferences).not.toHaveBeenCalled();
  });

  it("returns the signed-in user's saved brief", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({
      saved,
      user: { email: "person@example.com" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.getSavedPreferences).toHaveBeenCalledWith("user-1");
  });

  it("returns saved: null when the user has no brief yet", async () => {
    mocks.getSavedPreferences.mockResolvedValue(null);
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({
      saved: null,
      user: { email: "person@example.com" },
    });
  });

  it("returns 503 when session resolution fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getSessionUser.mockRejectedValue(new Error("auth down"));
    const response = await GET(request("GET"));
    expect(response.status).toBe(503);
    expect(await readJson(response)).toEqual({ error: "auth_unavailable" });
  });

  it("returns 500 when the saved brief cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getSavedPreferences.mockRejectedValue(new Error("db down"));
    const response = await GET(request("GET"));
    expect(response.status).toBe(500);
    expect(await readJson(response)).toEqual({ error: "read_failed" });
  });
});

describe("PUT /api/preferences", () => {
  it("rejects a cross-origin write before reading auth", async () => {
    const response = await PUT(
      request("PUT", {
        body: preferences,
        headers: { origin: "https://evil.example" },
      })
    );
    expect(response.status).toBe(403);
    expect(await readJson(response)).toEqual({ error: "forbidden_origin" });
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
    expect(mocks.saveUserPreferences).not.toHaveBeenCalled();
  });

  it("returns 401 when signed out and never writes", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const response = await PUT(request("PUT", { body: preferences }));
    expect(response.status).toBe(401);
    expect(mocks.saveUserPreferences).not.toHaveBeenCalled();
  });

  it("returns 403 for an unverified session and never writes", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      email: "person@example.com",
      emailVerified: false,
    });
    const response = await PUT(request("PUT", { body: preferences }));
    expect(response.status).toBe(403);
    expect(await readJson(response)).toEqual({
      error: "email_not_verified",
    });
    expect(mocks.saveUserPreferences).not.toHaveBeenCalled();
  });

  it("requires a JSON content type", async () => {
    const response = await PUT(
      request("PUT", {
        rawBody: JSON.stringify(preferences),
        headers: { "content-type": "text/plain" },
      })
    );
    expect(response.status).toBe(415);
    expect(mocks.saveUserPreferences).not.toHaveBeenCalled();
  });

  it("rejects a body over 8KB by content-length and while streaming", async () => {
    const big = JSON.stringify(preferences).padEnd(9000, " ");
    const declared = await PUT(
      request("PUT", {
        rawBody: big,
        headers: { "content-type": "application/json" },
      })
    );
    expect(declared.status).toBe(413);

    // A lying/omitted content-length is still stopped by the stream reader.
    const streamed = new Request("http://localhost:3000/api/preferences", {
      method: "PUT",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": nextIp(),
      },
      body: big,
    });
    expect(streamed.headers.get("content-length")).toBeNull();
    const response = await PUT(streamed);
    expect(response.status).toBe(413);
    expect(mocks.saveUserPreferences).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and invalid preference shapes", async () => {
    const malformed = await PUT(
      request("PUT", {
        rawBody: "{not json",
        headers: { "content-type": "application/json" },
      })
    );
    expect(malformed.status).toBe(400);

    const invalid = await PUT(
      request("PUT", {
        body: { ...preferences, loveNotes: ["vanilla"], avoidNotes: ["vanilla"] },
      })
    );
    expect(invalid.status).toBe(400);
    const payload = await readJson(invalid);
    expect(String(payload.error)).toContain("both loved and avoided");
    expect(mocks.saveUserPreferences).not.toHaveBeenCalled();

    const unknownField = await PUT(
      request("PUT", { body: { ...preferences, userId: "user-2" } })
    );
    expect(unknownField.status).toBe(400);
  });

  it("saves the canonical brief for the session user and ignores any browser user id", async () => {
    const response = await PUT(
      request("PUT", {
        body: { ...preferences, userId: undefined },
      })
    );
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({ saved });
    expect(mocks.saveUserPreferences).toHaveBeenCalledWith(
      "user-1",
      preferences
    );

    // Query-string user ids are ignored as well.
    mocks.saveUserPreferences.mockClear();
    const queryRequest = new Request(
      "http://localhost:3000/api/preferences?userId=user-2",
      {
        method: "PUT",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "x-forwarded-for": nextIp(),
        },
        body: JSON.stringify(preferences),
      }
    );
    const queryResponse = await PUT(queryRequest);
    expect(queryResponse.status).toBe(200);
    expect(mocks.saveUserPreferences).toHaveBeenCalledWith(
      "user-1",
      preferences
    );
  });

  it("forwards catalog membership failures as 422 with unknown selections", async () => {
    mocks.saveUserPreferences.mockResolvedValue({
      ok: false,
      unknownNotes: ["ghost-note"],
      unknownFamilies: [],
      unknownOccasions: [],
    });
    const response = await PUT(request("PUT", { body: preferences }));
    expect(response.status).toBe(422);
    const payload = await readJson(response);
    expect(payload.unknownNotes).toEqual(["ghost-note"]);
    expect(payload.unknownFamilies).toEqual([]);
    expect(payload.unknownOccasions).toEqual([]);
  });

  it("returns 503 on auth failure and 500 on save failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getSessionUser.mockRejectedValueOnce(new Error("auth down"));
    expect((await PUT(request("PUT", { body: preferences }))).status).toBe(503);

    mocks.saveUserPreferences.mockRejectedValueOnce(new Error("db down"));
    expect((await PUT(request("PUT", { body: preferences }))).status).toBe(500);
  });
});

describe("DELETE /api/preferences", () => {
  it("rejects a cross-origin delete", async () => {
    const response = await DELETE(
      request("DELETE", { headers: { origin: "https://evil.example" } })
    );
    expect(response.status).toBe(403);
    expect(mocks.deleteUserPreferences).not.toHaveBeenCalled();
  });

  it("returns 401 when signed out", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const response = await DELETE(request("DELETE"));
    expect(response.status).toBe(401);
    expect(mocks.deleteUserPreferences).not.toHaveBeenCalled();
  });

  it("returns 403 for an unverified session", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      email: "person@example.com",
      emailVerified: false,
    });
    const response = await DELETE(request("DELETE"));
    expect(response.status).toBe(403);
    expect(await readJson(response)).toEqual({
      error: "email_not_verified",
    });
    expect(mocks.deleteUserPreferences).not.toHaveBeenCalled();
  });

  it("deletes only the session user's brief and is idempotent", async () => {
    const first = await DELETE(request("DELETE"));
    expect(first.status).toBe(200);
    expect(await readJson(first)).toEqual({ ok: true });
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(mocks.deleteUserPreferences).toHaveBeenCalledWith("user-1");

    const second = await DELETE(request("DELETE"));
    expect(second.status).toBe(200);
    expect(mocks.deleteUserPreferences).toHaveBeenCalledTimes(2);
  });
});

describe("preferences route rate limit", () => {
  it("returns 429 with Retry-After after the per-client limit", async () => {
    const headers = {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      "x-forwarded-for": "198.51.100.200",
    };
    let lastStatus = 0;
    let lastRetryAfter: string | null = null;
    for (let index = 0; index < 61; index += 1) {
      const response = await GET(
        new Request("http://localhost:3000/api/preferences", {
          method: "GET",
          headers,
        })
      );
      lastStatus = response.status;
      lastRetryAfter = response.headers.get("retry-after");
    }
    expect(lastStatus).toBe(429);
    expect(Number(lastRetryAfter)).toBeGreaterThan(0);
  });
});
