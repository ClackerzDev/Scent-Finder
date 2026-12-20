import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createFragrance } from "./fragrances/route";
import { PATCH as updateFragrance } from "./fragrances/[id]/route";
import {
  DELETE as deleteUser,
  PATCH as updateUser,
} from "./users/[id]/route";

const mocks = vi.hoisted(() => ({
  resolveAdminAccess: vi.fn(),
  getDb: vi.fn(),
  createAdminFragrance: vi.fn(),
  updateAdminFragrance: vi.fn(),
  applyAdminUserAction: vi.fn(),
  deleteUserAsAdmin: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@/lib/admin/auth", () => ({
  resolveAdminAccess: mocks.resolveAdminAccess,
}));

vi.mock("@/lib/db/client", () => ({
  getDb: mocks.getDb,
}));

vi.mock("@/lib/admin/fragrances-dal", () => ({
  createAdminFragrance: mocks.createAdminFragrance,
  updateAdminFragrance: mocks.updateAdminFragrance,
}));

vi.mock("@/lib/admin/users-dal", () => ({
  applyAdminUserAction: mocks.applyAdminUserAction,
  deleteUserAsAdmin: mocks.deleteUserAsAdmin,
}));

vi.mock("next/cache", () => ({
  revalidateTag: mocks.revalidateTag,
}));

const admin = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin",
};
const fakeDb = { kind: "fake-db" };

const validFragrance = {
  slug: "test-amber-oud",
  name: "Test Amber Oud",
  brandSlug: "maison-test",
  newBrandName: null,
  concentration: "Eau de Parfum",
  audience: "unisex",
  pricePhp: 4500,
  priceUpdatedAt: "2026-12-18",
  status: "published",
  seasonCode: "all",
  longevity: "Moderate (6–8 h)",
  longevityLevel: 2,
  sillage: "Moderate",
  sillageLevel: 3,
  description: "An original summary of how this fragrance smells and wears.",
  occasions: ["Daily"],
  families: [{ family: "Woody/Musky", weight: 4 }],
  notes: [
    { noteSlug: "bergamot", layer: "top", strength: 4, dominant: true },
    { noteSlug: "rose", layer: "heart", strength: 3, dominant: false },
    { noteSlug: "oud", layer: "base", strength: 5, dominant: false },
  ],
};

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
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
  return new Request("http://localhost:3000/api/admin/test", init);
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
  mocks.createAdminFragrance.mockResolvedValue({
    ok: true,
    id: 26,
    slug: "test-amber-oud",
  });
  mocks.updateAdminFragrance.mockResolvedValue({
    ok: true,
    id: 26,
    slug: "test-amber-oud",
  });
  mocks.applyAdminUserAction.mockResolvedValue({ ok: true, changed: true });
  mocks.deleteUserAsAdmin.mockResolvedValue({ ok: true, changed: true });
});

describe("admin write guard", () => {
  it("rejects cross-origin writes before resolving auth", async () => {
    const response = await createFragrance(
      request("POST", {
        body: validFragrance,
        headers: { origin: "https://evil.example" },
      })
    );
    expect(response.status).toBe(403);
    expect(await json(response)).toMatchObject({ error: "forbidden_origin" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.resolveAdminAccess).not.toHaveBeenCalled();
    expect(mocks.createAdminFragrance).not.toHaveBeenCalled();
  });

  it("returns 401 for signed-out callers and 403 for non-admin members", async () => {
    mocks.resolveAdminAccess.mockResolvedValueOnce({
      status: "unauthenticated",
    });
    const signedOut = await deleteUser(request("DELETE"), params("user-1"));
    expect(signedOut.status).toBe(401);
    expect(await json(signedOut)).toMatchObject({ error: "unauthorized" });

    mocks.resolveAdminAccess.mockResolvedValueOnce({ status: "forbidden" });
    const forbidden = await deleteUser(request("DELETE"), params("user-1"));
    expect(forbidden.status).toBe(403);
    expect(await json(forbidden)).toMatchObject({ error: "forbidden" });
    expect(mocks.deleteUserAsAdmin).not.toHaveBeenCalled();
  });

  it("returns 503 when auth resolution throws", async () => {
    mocks.resolveAdminAccess.mockRejectedValueOnce(new Error("db down"));
    const response = await deleteUser(request("DELETE"), params("user-1"));
    expect(response.status).toBe(503);
    expect(await json(response)).toMatchObject({ error: "auth_unavailable" });
  });

  it("rate limits repeated writes from one client key", async () => {
    const clientIp = "203.0.113.200";
    let lastStatus = 0;
    let lastRetryAfter: string | null = null;
    for (let attempt = 0; attempt < 61; attempt += 1) {
      const response = await deleteUser(
        request("DELETE", { headers: { "x-forwarded-for": clientIp } }),
        params("user-1")
      );
      lastStatus = response.status;
      lastRetryAfter = response.headers.get("retry-after");
      if (attempt < 60) expect(response.status).toBe(200);
    }
    expect(lastStatus).toBe(429);
    expect(lastRetryAfter).toMatch(/^\d+$/);
  });
});

describe("admin fragrance create route", () => {
  it("validates content type, size, JSON, and input shape", async () => {
    const wrongType = await createFragrance(
      request("POST", {
        rawBody: "{}",
        headers: { "content-type": "text/plain" },
      })
    );
    expect(wrongType.status).toBe(415);

    const tooBig = await createFragrance(
      request("POST", {
        rawBody: JSON.stringify({
          ...validFragrance,
          description: "x".repeat(33 * 1024),
        }),
        headers: { "content-type": "application/json" },
      })
    );
    expect(tooBig.status).toBe(413);

    const malformed = await createFragrance(
      request("POST", {
        rawBody: "{not-json",
        headers: { "content-type": "application/json" },
      })
    );
    expect(malformed.status).toBe(400);
    expect(await json(malformed)).toMatchObject({ error: "invalid_json" });

    const invalid = await createFragrance(
      request("POST", { body: { ...validFragrance, slug: "Bad Slug" } })
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await json(invalid);
    expect(invalidBody.error).toBe("invalid_input");
    expect(Array.isArray(invalidBody.issues)).toBe(true);
    expect(
      (invalidBody.issues as { path: string }[]).some(
        (issue) => issue.path === "slug"
      )
    ).toBe(true);
    expect(mocks.createAdminFragrance).not.toHaveBeenCalled();
  });

  it("creates a fragrance with the re-read admin identity and refreshes the catalog tag", async () => {
    const response = await createFragrance(
      request("POST", { body: validFragrance })
    );
    expect(response.status).toBe(201);
    expect(await json(response)).toEqual({
      ok: true,
      fragrance: { id: 26, slug: "test-amber-oud" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.createAdminFragrance).toHaveBeenCalledTimes(1);
    expect(mocks.createAdminFragrance).toHaveBeenCalledWith(
      fakeDb,
      admin,
      expect.objectContaining({
        slug: "test-amber-oud",
        pricePhp: 4500,
        notes: expect.any(Array),
      })
    );
    expect(mocks.revalidateTag).toHaveBeenCalledWith("catalog", "max");
  });

  it("maps catalog errors to stable statuses and codes", async () => {
    mocks.createAdminFragrance.mockResolvedValueOnce({
      ok: false,
      code: "slug_taken",
      message: "Slug is already used.",
    });
    const conflict = await createFragrance(
      request("POST", { body: validFragrance })
    );
    expect(conflict.status).toBe(409);
    expect(await json(conflict)).toMatchObject({
      error: "slug_taken",
      message: "Slug is already used.",
    });

    mocks.createAdminFragrance.mockResolvedValueOnce({
      ok: false,
      code: "unknown_references",
      message: "Unknown notes.",
      issues: [{ path: "notes", message: "Unknown note." }],
    });
    const references = await createFragrance(
      request("POST", { body: validFragrance })
    );
    expect(references.status).toBe(422);
    expect(await json(references)).toMatchObject({
      error: "unknown_references",
      issues: [{ path: "notes", message: "Unknown note." }],
    });
    expect(mocks.revalidateTag).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking the database error", async () => {
    mocks.createAdminFragrance.mockRejectedValueOnce(
      new Error("secret database detail")
    );
    const response = await createFragrance(
      request("POST", { body: validFragrance })
    );
    expect(response.status).toBe(500);
    const body = await json(response);
    expect(body.error).toBe("create_failed");
    expect(JSON.stringify(body)).not.toContain("secret database detail");
    expect(mocks.revalidateTag).not.toHaveBeenCalled();
  });
});

describe("admin fragrance update route", () => {
  it("rejects invalid ids before parsing the body", async () => {
    const response = await updateFragrance(
      request("PATCH", { body: validFragrance }),
      params("0")
    );
    expect(response.status).toBe(400);
    expect(await json(response)).toMatchObject({ error: "invalid_id" });
    expect(mocks.updateAdminFragrance).not.toHaveBeenCalled();
  });

  it("updates a fragrance and refreshes the catalog tag", async () => {
    const response = await updateFragrance(
      request("PATCH", { body: validFragrance }),
      params("26")
    );
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({
      ok: true,
      fragrance: { id: 26, slug: "test-amber-oud" },
    });
    expect(mocks.updateAdminFragrance).toHaveBeenCalledWith(
      fakeDb,
      admin,
      26,
      expect.objectContaining({ slug: "test-amber-oud" })
    );
    expect(mocks.revalidateTag).toHaveBeenCalledWith("catalog", "max");
  });

  it("maps not found, conflicts, and unknown references", async () => {
    mocks.updateAdminFragrance.mockResolvedValueOnce({
      ok: false,
      code: "not_found",
      message: "Missing.",
    });
    expect(
      (
        await updateFragrance(
          request("PATCH", { body: validFragrance }),
          params("26")
        )
      ).status
    ).toBe(404);

    mocks.updateAdminFragrance.mockResolvedValueOnce({
      ok: false,
      code: "brand_exists",
      message: "Brand exists.",
      issues: [{ path: "newBrandName", message: "Brand exists." }],
    });
    const conflict = await updateFragrance(
      request("PATCH", { body: validFragrance }),
      params("26")
    );
    expect(conflict.status).toBe(409);
    expect(await json(conflict)).toMatchObject({
      error: "brand_exists",
      issues: [{ path: "newBrandName", message: "Brand exists." }],
    });

    mocks.updateAdminFragrance.mockResolvedValueOnce({
      ok: false,
      code: "unknown_brand",
      message: "Unknown brand.",
      issues: [{ path: "brandSlug", message: "Unknown brand." }],
    });
    expect(
      (
        await updateFragrance(
          request("PATCH", { body: validFragrance }),
          params("26")
        )
      ).status
    ).toBe(422);
    expect(mocks.revalidateTag).not.toHaveBeenCalled();
  });
});

describe("admin user routes", () => {
  it("validates ids and action bodies before calling the DAL", async () => {
    const badId = await updateUser(
      request("PATCH", { body: { action: "promote" } }),
      params(" user-1 ")
    );
    expect(badId.status).toBe(400);
    expect(await json(badId)).toMatchObject({ error: "invalid_id" });

    const badBody = await updateUser(
      request("PATCH", { body: { action: "delete" } }),
      params("user-1")
    );
    expect(badBody.status).toBe(400);
    expect(await json(badBody)).toMatchObject({ error: "invalid_input" });

    const tooBig = await updateUser(
      request("PATCH", {
        body: { action: "ban", reason: "x".repeat(5000) },
      }),
      params("user-1")
    );
    expect(tooBig.status).toBe(413);
    expect(mocks.applyAdminUserAction).not.toHaveBeenCalled();
  });

  it("applies a user action with the re-read admin identity", async () => {
    const response = await updateUser(
      request("PATCH", { body: { action: "ban", reason: " Spam " } }),
      params("user-2")
    );
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ ok: true, changed: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.applyAdminUserAction).toHaveBeenCalledWith(
      fakeDb,
      { id: admin.id, email: admin.email },
      "user-2",
      { action: "ban", reason: "Spam" }
    );
  });

  it("maps user action errors to 404/403/409", async () => {
    const cases = [
      ["not_found", 404],
      ["self_forbidden", 403],
      ["last_admin", 409],
      ["not_eligible", 409],
    ] as const;

    for (const [code, status] of cases) {
      mocks.applyAdminUserAction.mockResolvedValueOnce({
        ok: false,
        code,
        message: `error ${code}`,
      });
      const response = await updateUser(
        request("PATCH", { body: { action: "promote" } }),
        params("user-2")
      );
      expect(response.status).toBe(status);
      expect(await json(response)).toMatchObject({
        error: code,
        message: `error ${code}`,
      });
    }
  });

  it("deletes a user account and maps guard errors", async () => {
    const response = await deleteUser(request("DELETE"), params("user-2"));
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ ok: true, changed: true });
    expect(mocks.deleteUserAsAdmin).toHaveBeenCalledWith(
      fakeDb,
      { id: admin.id, email: admin.email },
      "user-2"
    );

    mocks.deleteUserAsAdmin.mockResolvedValueOnce({
      ok: false,
      code: "last_admin",
      message: "Last admin.",
    });
    const lastAdmin = await deleteUser(request("DELETE"), params("user-2"));
    expect(lastAdmin.status).toBe(409);
    expect(await json(lastAdmin)).toMatchObject({
      error: "last_admin",
      message: "Last admin.",
    });

    mocks.deleteUserAsAdmin.mockResolvedValueOnce({
      ok: false,
      code: "self_forbidden",
      message: "Cannot delete self.",
    });
    const self = await deleteUser(request("DELETE"), params("admin-1"));
    expect(self.status).toBe(403);

    mocks.deleteUserAsAdmin.mockResolvedValueOnce({
      ok: false,
      code: "not_found",
      message: "Missing.",
    });
    const missing = await deleteUser(request("DELETE"), params("user-3"));
    expect(missing.status).toBe(404);
  });

  it("returns 500 when the users DAL throws", async () => {
    mocks.applyAdminUserAction.mockRejectedValueOnce(new Error("db down"));
    const patch = await updateUser(
      request("PATCH", { body: { action: "unban" } }),
      params("user-2")
    );
    expect(patch.status).toBe(500);
    expect(await json(patch)).toMatchObject({ error: "update_failed" });

    mocks.deleteUserAsAdmin.mockRejectedValueOnce(new Error("db down"));
    const del = await deleteUser(request("DELETE"), params("user-2"));
    expect(del.status).toBe(500);
    expect(await json(del)).toMatchObject({ error: "delete_failed" });
  });
});
