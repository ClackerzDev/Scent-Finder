import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getUserFeedback: vi.fn(),
  saveUserFeedback: vi.fn(),
  deleteUserFeedback: vi.fn(),
}));

vi.mock("../../../lib/auth", () => ({
  getSessionUser: mocks.getSessionUser,
}));

vi.mock("../../../lib/dal/feedback", () => ({
  getUserFeedback: mocks.getUserFeedback,
  saveUserFeedback: mocks.saveUserFeedback,
  deleteUserFeedback: mocks.deleteUserFeedback,
}));

import { GET } from "./route";
import { DELETE, PUT } from "./[slug]/route";

const verifiedUser = {
  id: "user-1",
  email: "person@example.com",
  emailVerified: true,
};

const item = {
  fragranceId: 1,
  slug: "tom-ford-oud-wood",
  name: "Oud Wood",
  brand: "Tom Ford",
  wishlist: true,
  tried: false,
  owned: false,
  sentiment: "love",
  updatedAt: "2026-12-18T08:30:00.000Z",
};

const validBody = {
  wishlist: true,
  tried: false,
  owned: false,
  sentiment: "love",
};

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `192.0.2.${100 + (ipCounter % 150)}.${Math.floor(ipCounter / 150) + 1}`;
}

function request(
  method: string,
  options: {
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
    url?: string;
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
  return new Request(
    options.url ?? "http://localhost:3000/api/feedback",
    init
  );
}

function params(slug: string) {
  return { params: Promise.resolve({ slug }) };
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionUser.mockResolvedValue(verifiedUser);
  mocks.getUserFeedback.mockResolvedValue([item]);
  mocks.saveUserFeedback.mockResolvedValue({ ok: true, item });
  mocks.deleteUserFeedback.mockResolvedValue(true);
});

describe("GET /api/feedback", () => {
  it("returns only the verified session user's feedback", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ items: [item] });
    expect(mocks.getUserFeedback).toHaveBeenCalledWith("user-1");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("rejects signed-out and unverified callers", async () => {
    mocks.getSessionUser.mockResolvedValueOnce(null);
    const signedOut = await GET(request("GET"));
    expect(signedOut.status).toBe(401);
    expect(await json(signedOut)).toMatchObject({ error: "unauthorized" });
    expect(mocks.getUserFeedback).not.toHaveBeenCalled();

    mocks.getSessionUser.mockResolvedValueOnce({
      ...verifiedUser,
      emailVerified: false,
    });
    const unverified = await GET(request("GET"));
    expect(unverified.status).toBe(403);
    expect(await json(unverified)).toMatchObject({
      error: "email_not_verified",
    });
    expect(mocks.getUserFeedback).not.toHaveBeenCalled();
  });

  it("returns 503 when auth fails and 500 when the read fails", async () => {
    mocks.getSessionUser.mockRejectedValueOnce(new Error("auth down"));
    const authFailed = await GET(request("GET"));
    expect(authFailed.status).toBe(503);
    expect(await json(authFailed)).toMatchObject({ error: "auth_unavailable" });

    mocks.getUserFeedback.mockRejectedValueOnce(new Error("db down"));
    const readFailed = await GET(request("GET"));
    expect(readFailed.status).toBe(500);
    expect(await json(readFailed)).toMatchObject({ error: "read_failed" });
  });
});

describe("PUT /api/feedback/[slug]", () => {
  const slug = "tom-ford-oud-wood";

  it("rejects cross-origin writes before resolving auth", async () => {
    const response = await PUT(
      request("PUT", {
        body: validBody,
        headers: { origin: "https://evil.example" },
      }),
      params(slug)
    );
    expect(response.status).toBe(403);
    expect(await json(response)).toMatchObject({ error: "forbidden_origin" });
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
    expect(mocks.saveUserFeedback).not.toHaveBeenCalled();
  });

  it("requires a verified session", async () => {
    mocks.getSessionUser.mockResolvedValueOnce(null);
    const signedOut = await PUT(request("PUT", { body: validBody }), params(slug));
    expect(signedOut.status).toBe(401);
    expect(await json(signedOut)).toMatchObject({ error: "unauthorized" });

    mocks.getSessionUser.mockResolvedValueOnce({
      ...verifiedUser,
      emailVerified: false,
    });
    const unverified = await PUT(
      request("PUT", { body: validBody }),
      params(slug)
    );
    expect(unverified.status).toBe(403);
    expect(await json(unverified)).toMatchObject({
      error: "email_not_verified",
    });
    expect(mocks.saveUserFeedback).not.toHaveBeenCalled();
  });

  it("rejects malformed slugs, content types, oversized bodies, and invalid JSON", async () => {
    const badSlug = await PUT(
      request("PUT", { body: validBody }),
      params("Bad Slug!")
    );
    expect(badSlug.status).toBe(404);
    expect(await json(badSlug)).toMatchObject({ error: "fragrance_not_found" });

    const wrongType = await PUT(
      request("PUT", {
        rawBody: "{}",
        headers: { "content-type": "text/plain" },
      }),
      params(slug)
    );
    expect(wrongType.status).toBe(415);
    expect(await json(wrongType)).toMatchObject({
      error: "unsupported_media_type",
    });

    const tooBig = await PUT(
      request("PUT", {
        rawBody: JSON.stringify({ ...validBody, padding: "x".repeat(4096) }),
        headers: { "content-type": "application/json" },
      }),
      params(slug)
    );
    expect(tooBig.status).toBe(413);
    expect(await json(tooBig)).toMatchObject({ error: "payload_too_large" });

    const malformed = await PUT(
      request("PUT", {
        rawBody: "{not json",
        headers: { "content-type": "application/json" },
      }),
      params(slug)
    );
    expect(malformed.status).toBe(400);
    expect(await json(malformed)).toMatchObject({ error: "invalid_json" });
    expect(mocks.saveUserFeedback).not.toHaveBeenCalled();
  });

  it("validates the feedback shape and rejects unknown fields", async () => {
    const empty = await PUT(
      request("PUT", {
        body: {
          wishlist: false,
          tried: false,
          owned: false,
          sentiment: null,
        },
      }),
      params(slug)
    );
    expect(empty.status).toBe(400);
    const emptyBody = await json(empty);
    expect(emptyBody.error).toBe("invalid_input");
    expect(Array.isArray(emptyBody.issues)).toBe(true);

    const unknownField = await PUT(
      request("PUT", { body: { ...validBody, userId: "user-2" } }),
      params(slug)
    );
    expect(unknownField.status).toBe(400);

    const badSentiment = await PUT(
      request("PUT", { body: { ...validBody, sentiment: "hate" } }),
      params(slug)
    );
    expect(badSentiment.status).toBe(400);
    expect(mocks.saveUserFeedback).not.toHaveBeenCalled();
  });

  it("saves the feedback for the session user only", async () => {
    const response = await PUT(
      request("PUT", { body: validBody }),
      params(slug)
    );
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ item });
    expect(mocks.saveUserFeedback).toHaveBeenCalledTimes(1);
    expect(mocks.saveUserFeedback).toHaveBeenCalledWith(
      "user-1",
      slug,
      validBody
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("maps missing fragrances to 404 and save failures to 500", async () => {
    mocks.saveUserFeedback.mockResolvedValueOnce({
      ok: false,
      code: "fragrance_not_found",
    });
    const missing = await PUT(
      request("PUT", { body: validBody }),
      params(slug)
    );
    expect(missing.status).toBe(404);
    expect(await json(missing)).toMatchObject({ error: "fragrance_not_found" });

    mocks.saveUserFeedback.mockRejectedValueOnce(new Error("db down"));
    const failed = await PUT(
      request("PUT", { body: validBody }),
      params(slug)
    );
    expect(failed.status).toBe(500);
    expect(await json(failed)).toMatchObject({ error: "save_failed" });
  });
});

describe("DELETE /api/feedback/[slug]", () => {
  const slug = "tom-ford-oud-wood";

  it("rejects cross-origin deletes before resolving auth", async () => {
    const response = await DELETE(
      request("DELETE", { headers: { origin: "https://evil.example" } }),
      params(slug)
    );
    expect(response.status).toBe(403);
    expect(mocks.getSessionUser).not.toHaveBeenCalled();
  });

  it("requires a verified session and a valid slug", async () => {
    mocks.getSessionUser.mockResolvedValueOnce(null);
    const signedOut = await DELETE(request("DELETE"), params(slug));
    expect(signedOut.status).toBe(401);

    mocks.getSessionUser.mockResolvedValueOnce({
      ...verifiedUser,
      emailVerified: false,
    });
    const unverified = await DELETE(request("DELETE"), params(slug));
    expect(unverified.status).toBe(403);

    const badSlug = await DELETE(request("DELETE"), params("../etc"));
    expect(badSlug.status).toBe(404);
    expect(mocks.deleteUserFeedback).not.toHaveBeenCalled();
  });

  it("deletes for the session user and reports whether a row was removed", async () => {
    const response = await DELETE(request("DELETE"), params(slug));
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ ok: true, removed: true });
    expect(mocks.deleteUserFeedback).toHaveBeenCalledWith("user-1", slug);

    mocks.deleteUserFeedback.mockResolvedValueOnce(false);
    const alreadyGone = await DELETE(request("DELETE"), params(slug));
    expect(alreadyGone.status).toBe(200);
    expect(await json(alreadyGone)).toEqual({ ok: true, removed: false });
  });

  it("returns 500 when the delete fails", async () => {
    mocks.deleteUserFeedback.mockRejectedValueOnce(new Error("db down"));
    const response = await DELETE(request("DELETE"), params(slug));
    expect(response.status).toBe(500);
    expect(await json(response)).toMatchObject({ error: "delete_failed" });
  });
});

describe("feedback route rate limiting", () => {
  it("returns 429 after the per-client limit is reached", async () => {
    const clientIp = "203.0.113.77";
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const response = await GET(
        request("GET", { headers: { "x-forwarded-for": clientIp } })
      );
      expect(response.status).toBe(200);
    }
    const limited = await GET(
      request("GET", { headers: { "x-forwarded-for": clientIp } })
    );
    expect(limited.status).toBe(429);
    expect(await json(limited)).toMatchObject({ error: "rate_limited" });
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
  });
});
