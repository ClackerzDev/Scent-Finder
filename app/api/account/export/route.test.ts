import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getDb: vi.fn(),
  buildAccountExport: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getSessionUser: mocks.getSessionUser,
}));

vi.mock("@/lib/db/client", () => ({
  getDb: mocks.getDb,
}));

vi.mock("@/lib/dal/account-export", () => ({
  buildAccountExport: mocks.buildAccountExport,
}));

import { GET } from "./route";

const payload = {
  exportedAt: "2026-12-18T08:30:00.000Z",
  account: {
    id: "user-1",
    email: "person@example.com",
    name: "Person",
    emailVerified: true,
    role: "user",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  savedBrief: null,
  feedback: [],
  submissions: [],
};

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `192.0.2.${ipCounter}`;
}

function request(ip?: string): Request {
  return new Request("http://localhost:3000/api/account/export", {
    method: "GET",
    headers: {
      host: "localhost:3000",
      "x-forwarded-for": ip ?? nextIp(),
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionUser.mockResolvedValue({
    id: "user-1",
    email: "person@example.com",
    emailVerified: true,
  });
  mocks.getDb.mockResolvedValue({ kind: "fake-db" });
  mocks.buildAccountExport.mockResolvedValue(payload);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/account/export", () => {
  it("downloads the verified user's own export as a no-store JSON attachment", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/json; charset=utf-8"
    );
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="scent-match-account-export-2026-12-18.json"'
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(JSON.parse(await response.text())).toEqual(payload);
    expect(mocks.buildAccountExport).toHaveBeenCalledWith(
      { kind: "fake-db" },
      "user-1",
      expect.any(Date)
    );
  });

  it("returns 401 when signed out and 403 for unverified accounts", async () => {
    mocks.getSessionUser.mockResolvedValueOnce(null);
    const signedOut = await GET(request());
    expect(signedOut.status).toBe(401);
    expect(await signedOut.json()).toEqual({ error: "unauthorized" });
    expect(signedOut.headers.get("cache-control")).toBe("no-store");

    mocks.getSessionUser.mockResolvedValueOnce({
      id: "user-1",
      email: "person@example.com",
      emailVerified: false,
    });
    const unverified = await GET(request());
    expect(unverified.status).toBe(403);
    expect(await unverified.json()).toEqual({ error: "email_not_verified" });
    expect(mocks.buildAccountExport).not.toHaveBeenCalled();
  });

  it("returns 401 if the account disappeared after auth", async () => {
    mocks.buildAccountExport.mockResolvedValueOnce(null);
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
  });

  it("returns 503 when auth fails and 500 when export building fails", async () => {
    mocks.getSessionUser.mockRejectedValueOnce(new Error("auth down"));
    const authFailed = await GET(request());
    expect(authFailed.status).toBe(503);
    expect(await authFailed.json()).toEqual({ error: "auth_unavailable" });

    mocks.buildAccountExport.mockRejectedValueOnce(new Error("db down"));
    const exportFailed = await GET(request());
    expect(exportFailed.status).toBe(500);
    expect(await exportFailed.json()).toEqual({ error: "export_failed" });
  });

  it("rate limits repeated export requests per client key", async () => {
    const clientIp = "203.0.113.201";
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const response = await GET(request(clientIp));
      expect(response.status).toBe(200);
    }
    const limited = await GET(request(clientIp));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "rate_limited" });
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(mocks.getSessionUser).toHaveBeenCalledTimes(60);
  });
});
