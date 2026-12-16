import { describe, expect, it, vi } from "vitest";
import { recommendationPreferencesSchema } from "../recommendations/input";
import {
  deleteAccountPreferences,
  fetchAccountPreferences,
  parseAccountPreferencesPayload,
  parseSavedPreferences,
  putAccountPreferences,
} from "./account";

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("preference payload guards", () => {
  it("parses a saved brief", () => {
    expect(parseSavedPreferences(saved)).toEqual(saved);
  });

  it("rejects malformed saved briefs", () => {
    expect(parseSavedPreferences(null)).toBeNull();
    expect(parseSavedPreferences({ ...saved, updatedAt: 1 })).toBeNull();
    expect(
      parseSavedPreferences({ ...saved, preferences: { loveNotes: ["Bad"] } })
    ).toBeNull();
  });

  it("parses an account payload with or without a saved brief", () => {
    expect(
      parseAccountPreferencesPayload({
        saved: null,
        user: { email: "a@example.com" },
      })
    ).toEqual({ saved: null, user: { email: "a@example.com" } });
    expect(
      parseAccountPreferencesPayload({
        saved,
        user: { email: "a@example.com" },
      })
    ).toEqual({ saved, user: { email: "a@example.com" } });
  });

  it("rejects payloads missing fields or with a bad shape", () => {
    expect(parseAccountPreferencesPayload({ user: { email: "a@b.c" } })).toBeNull();
    expect(
      parseAccountPreferencesPayload({ saved: null, user: {} })
    ).toBeNull();
    expect(
      parseAccountPreferencesPayload({ saved: { nope: true }, user: { email: "a@b.c" } })
    ).toBeNull();
    expect(parseAccountPreferencesPayload(null)).toBeNull();
  });
});

describe("fetchAccountPreferences", () => {
  it("requests the preferences endpoint and parses a signed-in payload", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(input).toBe("/api/preferences");
      expect(init?.method).toBe("GET");
      expect(init?.credentials).toBe("same-origin");
      expect(init?.cache).toBe("no-store");
      return jsonResponse({ saved, user: { email: "a@example.com" } });
    });

    const result = await fetchAccountPreferences({ fetchImpl });
    expect(result).toEqual({
      ok: true,
      data: { saved, user: { email: "a@example.com" } },
    });
  });

  it("surfaces a signed-out response as an unauthorized failure", async () => {
    const result = await fetchAccountPreferences({
      fetchImpl: async () => jsonResponse({ error: "unauthorized" }, 401),
    });
    expect(result).toEqual({
      ok: false,
      status: 401,
      code: "unauthorized",
      unknownNotes: undefined,
      unknownFamilies: undefined,
      unknownOccasions: undefined,
    });
  });

  it("reports invalid JSON responses instead of trusting them", async () => {
    const result = await fetchAccountPreferences({
      fetchImpl: async () => new Response("not json", { status: 200 }),
    });
    expect(result).toMatchObject({
      ok: false,
      code: "invalid_response",
    });
  });

  it("reports network and abort failures", async () => {
    const network = await fetchAccountPreferences({
      fetchImpl: async () => {
        throw new TypeError("offline");
      },
    });
    expect(network).toMatchObject({ ok: false, status: 0, code: "network" });

    const aborted = await fetchAccountPreferences({
      fetchImpl: async () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      },
    });
    expect(aborted).toMatchObject({ ok: false, status: 0, code: "aborted" });
  });
});

describe("putAccountPreferences", () => {
  it("sends the canonical brief as JSON and returns the saved copy", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(input).toBe("/api/preferences");
      expect(init?.method).toBe("PUT");
      expect(init?.headers).toEqual({ "Content-Type": "application/json" });
      expect(JSON.parse(String(init?.body))).toEqual(preferences);
      return jsonResponse({ saved });
    });

    const result = await putAccountPreferences(preferences, { fetchImpl });
    expect(result).toEqual({ ok: true, data: saved });
  });

  it("forwards catalog membership failures from a 422", async () => {
    const result = await putAccountPreferences(preferences, {
      fetchImpl: async () =>
        jsonResponse(
          {
            error: "stale",
            unknownNotes: ["vanilla"],
            unknownFamilies: [],
            unknownOccasions: [],
          },
          422
        ),
    });
    expect(result).toMatchObject({
      ok: false,
      status: 422,
      code: "stale",
      unknownNotes: ["vanilla"],
    });
  });

  it("reports an invalid success payload", async () => {
    const result = await putAccountPreferences(preferences, {
      fetchImpl: async () => jsonResponse({ saved: null }),
    });
    expect(result).toMatchObject({ ok: false, code: "invalid_response" });
  });
});

describe("deleteAccountPreferences", () => {
  it("sends a DELETE and treats success as done", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(input).toBe("/api/preferences");
      expect(init?.method).toBe("DELETE");
      return jsonResponse({ ok: true });
    });
    await expect(deleteAccountPreferences({ fetchImpl })).resolves.toEqual({
      ok: true,
      data: null,
    });
  });

  it("surfaces failures", async () => {
    const result = await deleteAccountPreferences({
      fetchImpl: async () => jsonResponse({ error: "unauthorized" }, 401),
    });
    expect(result).toMatchObject({ ok: false, status: 401, code: "unauthorized" });
  });
});
